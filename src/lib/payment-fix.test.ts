import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { discountOfConcept } from "./charge-discount";
import { type TreatmentPlan, MAX_QTY, planItems, plansStore, qtyOf, unadvance, qtyName } from "./clinical";
import { atOnDay, changePaymentDate, chargeToItem, correctPayment, deletePayment, setVoided } from "./finance";
import { type Payment, UNLINKED_PAYMENT, addPayment, addPayments, paymentsStore } from "./payments";

// Los almacenes usan localStorage del navegador: se simula uno en memoria.
beforeAll(() => {
  const mem = new Map<string, string>();
  const area = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  vi.stubGlobal("window", { localStorage: area, sessionStorage: area, addEventListener: () => {}, removeEventListener: () => {} });
});

const PID = 7;
const plan = (): TreatmentPlan => ({ name: "x", total: 4, done: 2, price: 380, paidBase: 0, items: [{ id: "a", name: "Ortodoncia", total: 4, done: 2, price: 380, paid: 180 }] });
const pay = (id: number, amount: number, extra: Partial<Payment> = {}): Payment => ({ id, no: "B001-000200", patient: "Ana", concept: "Ortodoncia", amount, method: "Efectivo", date: "", at: "2026-11-02T10:00:00Z", itemId: "a", patientId: PID, ...extra });
const item = () => planItems(plansStore.get()[PID])[0];

beforeEach(() => { plansStore.set({ [PID]: plan() }); paymentsStore.set([]); });

describe("corregir y retornar pagos del plan", () => {
  it("lee el descuento que quedó en el concepto", () => {
    expect(discountOfConcept("Ortodoncia (desc. CONTROL20 −S/ 20)")).toBe(20);
    expect(discountOfConcept("Ortodoncia (desc. Manual · Cortesía −S/ 1,250.5)")).toBe(1250.5);
    expect(discountOfConcept("Ortodoncia")).toBe(0);
  });
  it("anular devuelve lo pagado y restablecer lo vuelve a aplicar", () => {
    const p = pay(1, 100);
    paymentsStore.set([p]);
    setVoided(p, true);
    expect(item().paid).toBe(80);
    expect(paymentsStore.get()[0].voided).toBe(true);
    setVoided(p, false);
    expect(item().paid).toBe(180);
    expect(paymentsStore.get()[0].voided).toBeUndefined();
  });
  it("anular un pago con descuento recupera también el precio del tratamiento", () => {
    // el plan ya refleja un descuento de S/ 20 (precio 380 en vez de 400) sobre un pago de S/ 80
    const p = pay(2, 80, { concept: "Ortodoncia (desc. CONTROL20 −S/ 20)" });
    paymentsStore.set([p]);
    setVoided(p, true);
    expect(item()).toMatchObject({ paid: 100, price: 400 });
    setVoided(p, false);
    expect(item()).toMatchObject({ paid: 180, price: 380 });
  });
  it("corregir el monto ajusta el «pagado» por la diferencia", () => {
    const p = pay(3, 100);
    paymentsStore.set([p]);
    expect(correctPayment(p, { amount: 70, method: "Yape" })).toEqual({ ok: true });
    expect(paymentsStore.get()[0]).toMatchObject({ amount: 70, method: "Yape" });
    expect(item().paid).toBe(150);
  });
  it("corregir también cambia el concepto y no admite uno vacío", () => {
    const p = pay(5, 100);
    paymentsStore.set([p]);
    expect(correctPayment(p, { amount: 100, method: "Efectivo", concept: "  Limpieza  " }).ok).toBe(true);
    expect(paymentsStore.get()[0].concept).toBe("Limpieza");
    expect(correctPayment(p, { amount: 100, method: "Efectivo", concept: " " }).ok).toBe(false);
  });
  it("un cobro de S/ 0 solo vale en un tratamiento de un servicio marcado «Sin costo»", () => {
    const p = pay(9, 100);
    paymentsStore.set([p]);
    expect(correctPayment(p, { amount: 0, method: "Efectivo" }).ok).toBe(false);
    // precio 0 pero sin la marca «Sin costo»: no se admite
    plansStore.set({ [PID]: { name: "x", total: 1, done: 0, price: 0, paidBase: 0, items: [{ id: "a", name: "Canasta Navideña", total: 1, done: 0, price: 0, paid: 0 }] } });
    const y = pay(11, 5, { concept: "Canasta Navideña" });
    paymentsStore.set([y]);
    expect(correctPayment(y, { amount: 0, method: "Efectivo" }).ok).toBe(false);
    plansStore.set({ [PID]: { name: "x", total: 1, done: 0, price: 0, paidBase: 0, items: [{ id: "a", name: "Canasta Navideña", total: 1, done: 0, price: 0, paid: 0, free: true }] } });
    const z = pay(10, 0, { concept: "Canasta Navideña" });
    paymentsStore.set([z]);
    expect(correctPayment(z, { amount: 0, method: "Yape" })).toEqual({ ok: true });
    expect(item().paid).toBe(0);
  });
  it("no deja corregir a un monto inválido, a más del saldo ni un pago anulado", () => {
    const p = pay(4, 100);
    paymentsStore.set([p]);
    expect(correctPayment(p, { amount: 0, method: "Efectivo" }).ok).toBe(false);
    const sobre = correctPayment(p, { amount: 400, method: "Efectivo" }); // máximo: 380 − (180 − 100) = 300
    expect(sobre.ok).toBe(false);
    expect(sobre.ok === false && sobre.error).toContain("300");
    expect(item().paid).toBe(180); // nada cambió
    const v = { ...p, voided: true };
    expect(correctPayment(v, { amount: 50, method: "Efectivo" }).ok).toBe(false);
  });
  it("quitar la última sesión no baja de cero", () => {
    expect(planItems(unadvance(plan(), "a"))[0].done).toBe(1);
    const cero: TreatmentPlan = { ...plan(), items: [{ ...plan().items![0], done: 0 }] };
    expect(planItems(unadvance(cero, "a"))[0].done).toBe(0);
  });
  it("eliminar definitivamente quita el cobro y devuelve su saldo y su descuento al tratamiento", () => {
    const p = pay(5, 80, { concept: "Ortodoncia (desc. CONTROL20 −S/ 20)" });
    const otro = pay(6, 50, { no: "B001-000201" });
    paymentsStore.set([p, otro]);
    deletePayment(p);
    expect(paymentsStore.get().map((x) => x.id)).toEqual([6]); // desaparece de la lista
    expect(item()).toMatchObject({ paid: 100, price: 400 });
  });
  it("eliminar un cobro que ya estaba anulado no vuelve a restar al plan", () => {
    const p = pay(7, 100);
    paymentsStore.set([p]);
    setVoided(p, true); // paid 180 → 80
    deletePayment({ ...p, voided: true });
    expect(paymentsStore.get()).toEqual([]);
    expect(item().paid).toBe(80);
  });
  it("eliminar un cobro que no existe no cambia nada", () => {
    paymentsStore.set([pay(8, 10)]);
    deletePayment(pay(999, 10));
    expect(paymentsStore.get()).toHaveLength(1);
    expect(item().paid).toBe(180);
  });
});

describe("todo cobro va enlazado a un tratamiento", () => {
  const base = { patient: "Ana", concept: "Consulta", amount: 50, method: "Efectivo" as const, date: "" };
  it("no deja registrar un cobro sin tratamiento o sin paciente", () => {
    expect(() => addPayment(base)).toThrow(UNLINKED_PAYMENT);
    expect(() => addPayment({ ...base, itemId: "a" })).toThrow(UNLINKED_PAYMENT);
    expect(() => addPayment({ ...base, patientId: PID })).toThrow(UNLINKED_PAYMENT);
    expect(() => addPayments([{ concept: "Consulta", amount: 50 }], { patient: "Ana", method: "Efectivo", date: "", patientId: PID })).toThrow(UNLINKED_PAYMENT);
    expect(paymentsStore.get()).toEqual([]); // no quedó nada a medias
  });
  it("un cobro enlazado suma en Finanzas y en el plan por el mismo monto", () => {
    const p = chargeToItem({ patientId: PID, patient: "Ana", itemId: "a", concept: "Ortodoncia", amount: 100, method: "Yape", date: "" });
    expect(p).toMatchObject({ itemId: "a", patientId: PID, amount: 100 });
    expect(paymentsStore.get().reduce((n, x) => n + x.amount, 0)).toBe(100);
    expect(item().paid).toBe(280); // 180 + 100
  });
  it("con descuento se cobra menos, el plan baja su precio y el saldo cuadra", () => {
    const disc = { amt: 20, label: "CONTROL20", err: "", t: "code" as const, id: "k1", total: 80 };
    const p = chargeToItem({ patientId: PID, patient: "Ana", itemId: "a", concept: "Ortodoncia", amount: 100, method: "Efectivo", date: "", disc });
    expect(p.amount).toBe(80);
    expect(p.concept).toBe("Ortodoncia (desc. CONTROL20 −S/ 20)");
    expect(item()).toMatchObject({ paid: 260, price: 360 });
  });
});

describe("cantidad de tratamientos iguales", () => {
  it("numera las unidades y deja el nombre tal cual si es una sola", () => {
    expect(qtyName("Carilla de resina", 1)).toBe("Carilla de resina");
    expect(qtyName("  Carilla de resina ", 2)).toBe("Carilla de resina ×2");
          });
  it("una cantidad inválida cuenta como 1 y hay un máximo", () => {
    for (const v of ["", "0", "-3", "abc", undefined, NaN]) expect(qtyOf(v as string)).toBe(1);
    expect(qtyOf("2")).toBe(2);
    expect(qtyOf("3.9")).toBe(3);
    expect(qtyOf("99")).toBe(MAX_QTY);
    expect(qtyName("X", 999)).toBe("X ×" + MAX_QTY);
  });
});

describe("cambiar la fecha de un cobro (pagos retroactivos)", () => {
  it("cambia solo el día y conserva la hora de Lima", () => {
    // 10:00 UTC = 05:00 en Lima
    expect(atOnDay("2026-11-02T10:00:00Z", "2026-10-20")).toBe("2026-10-20T10:00:00.000Z");
    // 03:30 UTC del día 3 = 22:30 del día 2 en Lima: el nuevo día se interpreta en hora de Lima
    expect(atOnDay("2026-11-03T03:30:00Z", "2026-10-20")).toBe("2026-10-21T03:30:00.000Z");
  });
  it("no toca monto, saldo ni método", () => {
    paymentsStore.set([pay(1, 100)]);
    expect(changePaymentDate(paymentsStore.get(), "2026-10-20", "2026-11-04")).toEqual({ ok: true });
    const p = paymentsStore.get()[0];
    expect(p.at).toBe("2026-10-20T10:00:00.000Z");
    expect(p.amount).toBe(100);
    expect(p.method).toBe("Efectivo");
    expect(item().paid).toBe(180);
  });
  it("rechaza fechas futuras o inválidas", () => {
    paymentsStore.set([pay(1, 100)]);
    expect(changePaymentDate(paymentsStore.get(), "2026-11-05", "2026-11-04")).toMatchObject({ ok: false });
    expect(changePaymentDate(paymentsStore.get(), "", "2026-11-04")).toMatchObject({ ok: false });
    expect(changePaymentDate(paymentsStore.get(), "2026-13-45", "2026-11-04")).toMatchObject({ ok: false });
    expect(paymentsStore.get()[0].at).toBe("2026-11-02T10:00:00Z");
  });
  it("un pago nuevo puede registrarse con fecha anterior", () => {
    const made = chargeToItem({ patientId: PID, patient: "Ana", itemId: "a", concept: "Ortodoncia", amount: 50, method: "Yape", date: "", at: "2026-10-15T15:00:00.000Z" });
    expect(made.at).toBe("2026-10-15T15:00:00.000Z");
    expect(item().paid).toBe(230);
  });
});
