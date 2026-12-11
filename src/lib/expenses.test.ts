import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type ExpenseInput, EXPENSE_CATEGORIES, addExpense, expensesStore, missingEvidence, restoreExpense, sumExpenses, validateExpense, voidExpense } from "./expenses";
import { type ModData, modStore } from "./mod";

beforeAll(() => {
  const mem = new Map<string, string>();
  const area = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  vi.stubGlobal("window", { localStorage: area, sessionStorage: area, addEventListener: () => {}, removeEventListener: () => {} });
});

const TODAY = "2026-11-07";
const base = (extra: Partial<ExpenseInput> = {}): ExpenseInput => ({ date: "2026-11-05", kind: "servicio", category: "Alquiler", supplier: "Inmobiliaria Sol", docType: "Recibo", docNo: "R-001", concept: "Alquiler de noviembre", amount: 1500, method: "Transferencia", ...extra });
const supply = (extra: Partial<ExpenseInput> = {}): ExpenseInput => base({ kind: "suministro", category: undefined, concept: undefined, amount: undefined, docType: "Factura", docNo: "F001-123", lines: [{ invId: "m1", name: "Guantes", u: "caja", qty: 4, unitCost: 25.5 }], ...extra });

beforeEach(() => {
  expensesStore.set([]);
  const m = modStore.get();
  modStore.set({ ...m, inv: [{ id: "m1", code: "MAT-001", n: "Guantes", u: "caja", qty: 2, min: 5, venc: "", cost: 20 }] } as ModData);
});

describe("egresos: validación", () => {
  it("rechaza fechas futuras, proveedor vacío, RUC mal escrito y comprobante sin número", () => {
    expect(validateExpense(base({ date: "2026-11-08" }), [], TODAY)).toMatch(/futura/);
    expect(validateExpense(base({ supplier: " " }), [], TODAY)).toMatch(/proveedor/);
    expect(validateExpense(base({ ruc: "123" }), [], TODAY)).toMatch(/RUC/);
    expect(validateExpense(base({ docNo: "" }), [], TODAY)).toMatch(/número del comprobante/);
    expect(validateExpense(base({ docType: "Sin comprobante", docNo: "" }), [], TODAY)).toBe("");
  });
  it("servicios: categoría, descripción y monto obligatorios", () => {
    expect(validateExpense(base({ category: "Cualquiera" }), [], TODAY)).toMatch(/categoría/);
    expect(validateExpense(base({ concept: "a" }), [], TODAY)).toMatch(/Describe/);
    expect(validateExpense(base({ amount: 0 }), [], TODAY)).toMatch(/monto/);
    expect(EXPENSE_CATEGORIES).toContain("Alquiler");
    expect(validateExpense(base(), [], TODAY)).toBe("");
  });
  it("suministros: al menos un producto, cantidad y costo positivos, y producto existente", () => {
    const inv = modStore.get().inv;
    expect(validateExpense(supply({ lines: [] }), inv, TODAY)).toMatch(/al menos un producto/);
    expect(validateExpense(supply({ lines: [{ invId: "m1", name: "Guantes", u: "caja", qty: 0, unitCost: 5 }] }), inv, TODAY)).toMatch(/cantidad/);
    expect(validateExpense(supply({ lines: [{ invId: "m1", name: "Guantes", u: "caja", qty: 1, unitCost: 0 }] }), inv, TODAY)).toMatch(/costo/);
    expect(validateExpense(supply({ lines: [{ invId: "zz", name: "Fantasma", u: "u", qty: 1, unitCost: 5 }] }), inv, TODAY)).toMatch(/ya no está/);
    expect(validateExpense(supply({ lines: [{ name: "Nuevo", u: "", qty: 1, unitCost: 5 }] }), inv, TODAY)).toMatch(/unidad/);
    expect(validateExpense(supply(), inv, TODAY)).toBe("");
  });
});

describe("egresos: inventario", () => {
  it("un suministro suma el stock, actualiza el costo y calcula el total", () => {
    const e = addExpense(supply(), TODAY);
    expect(e.amount).toBe(102); // 4 × 25.50
    expect(e.category).toBe("Suministros");
    expect(e.concept).toBe("Guantes ×4");
    const it = modStore.get().inv.find((x) => x.id === "m1")!;
    expect(it.qty).toBe(6);
    expect(it.cost).toBe(25.5);
    expect(expensesStore.get()).toHaveLength(1);
  });
  it("un producto nuevo se crea en el inventario con lo comprado", () => {
    const e = addExpense(supply({ lines: [{ name: "Resina A2", u: "jeringa", qty: 3, unitCost: 40 }] }), TODAY);
    const made = modStore.get().inv.find((x) => x.n === "Resina A2")!;
    expect(made).toMatchObject({ u: "jeringa", qty: 3, cost: 40 });
    expect(e.lines![0]).toMatchObject({ invId: made.id, isNew: true });
  });
  it("un servicio no toca el inventario", () => {
    const before = JSON.stringify(modStore.get().inv);
    const e = addExpense(base(), TODAY);
    expect(e.amount).toBe(1500);
    expect(JSON.stringify(modStore.get().inv)).toBe(before);
  });
  it("una compra inválida no guarda nada ni cambia el stock", () => {
    expect(() => addExpense(supply({ lines: [{ invId: "m1", name: "Guantes", u: "caja", qty: 4, unitCost: 0 }] }), TODAY)).toThrow(/costo/);
    expect(expensesStore.get()).toHaveLength(0);
    expect(modStore.get().inv[0].qty).toBe(2);
  });
  it("anular devuelve el stock (sin bajar de 0) y restablecer lo vuelve a sumar", () => {
    const e = addExpense(supply(), TODAY);
    expect(modStore.get().inv[0].qty).toBe(6);
    voidExpense(e);
    expect(modStore.get().inv[0].qty).toBe(2);
    expect(sumExpenses(expensesStore.get())).toBe(0);
    restoreExpense(e);
    expect(modStore.get().inv[0].qty).toBe(6);
    expect(sumExpenses(expensesStore.get())).toBe(102);
    // si ya se gastó parte del stock, anular no deja cantidades negativas
    modStore.set({ ...modStore.get(), inv: modStore.get().inv.map((x) => ({ ...x, qty: 1 })) });
    voidExpense(e);
    expect(modStore.get().inv[0].qty).toBe(0);
  });
});

describe("bancarización: evidencia desde S/ 2,000", () => {
  const base = { date: "2026-01-10", kind: "servicio" as const, supplier: "Inmobiliaria", docType: "Factura" as const, docNo: "F001-1", category: "Alquiler", concept: "Alquiler enero", method: "Transferencia" as const };
  const ev = [{ id: 1, n: "voucher.png", s: "10 KB", date: "2026-01-10" }];
  it("exige evidencia desde S/ 2,000", () => {
    expect(validateExpense({ ...base, amount: 1999.99 }, [], "2026-01-11")).toBe("");
    expect(validateExpense({ ...base, amount: 2000 }, [], "2026-01-11")).toMatch(/bancarización/);
    expect(validateExpense({ ...base, amount: 2000, evidence: ev }, [], "2026-01-11")).toBe("");
  });
  it("las compras del SIRE se completan después", () => {
    expect(validateExpense({ ...base, amount: 5000, car: "x".repeat(27) }, [], "2026-01-11")).toBe("");
  });
  it("lista las que faltan", () => {
    const e = (id: number, amount: number, evidence?: typeof ev, voided?: boolean) => ({ id, amount, evidence, voided }) as never;
    expect(missingEvidence([e(1, 2500), e(2, 2500, ev), e(3, 100), e(4, 3000, undefined, true)]).map((x) => x.id)).toEqual([1]);
  });
});
