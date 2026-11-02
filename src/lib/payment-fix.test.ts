import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { discountOfConcept } from "./charge-discount";
import { type TreatmentPlan, planItems, plansStore, unadvance } from "./clinical";
import { correctPayment, deletePayment, setVoided } from "./finance";
import { type Payment, paymentsStore } from "./payments";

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
