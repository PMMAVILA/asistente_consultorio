import { describe, expect, it } from "vitest";
import type { TreatmentPlan } from "./clinical";
import type { Patient } from "./patients";
import type { Payment } from "./payments";
import { buildReports, receivablesReport } from "./reports";

const TODAY = "2026-11-07";
const pat = (id: number, name: string, dni: string): Patient => ({ id, name, dni, phone: "999" + id, alerts: [] } as unknown as Patient);
const patients = [pat(1, "Ana Ruiz", "11111111"), pat(2, "Beto Paz", "22222222")];
const plans: Record<number, TreatmentPlan> = {
  1: { name: "x", total: 0, done: 0, price: 0, paidBase: 0, items: [
    { id: "a", name: "Carilla de resina ×2", total: 2, done: 1, price: 500, paid: 200, at: "2026-10-20" },
    { id: "b", name: "Limpieza", total: 1, done: 1, price: 80, paid: 80, at: "2026-10-01" }, // pagado: no debe salir
  ] },
  2: { name: "x", total: 0, done: 0, price: 0, paidBase: 0, items: [{ id: "c", name: "Ortodoncia", total: 12, done: 3, price: 3000, paid: 1000, at: "2026-06-01" }] },
};
const pay = (id: number, patientId: number, itemId: string, amount: number, at: string, voided = false): Payment => ({ id, no: "B001-" + id, patient: "x", concept: "x", amount, method: "Efectivo", date: "", at, itemId, patientId, ...(voided ? { voided: true } : {}) });
const payments = [pay(1, 1, "a", 200, "2026-11-01T15:00:00Z"), pay(2, 2, "c", 1000, "2026-08-10T15:00:00Z"), pay(3, 2, "c", 500, "2026-11-05T15:00:00Z", true)]; // el último está anulado

describe("reporte de cuentas por cobrar", () => {
  const r = receivablesReport({ today: TODAY, patients, plans, payments, services: [{ id: 1, name: "Carilla de resina", code: "TRT-021", desc: "", price: "" }] });
  it("solo lista tratamientos con saldo, con su antigüedad desde el último pago válido", () => {
    const rows = r.detail.table.rows;
    expect(rows).toHaveLength(2);
    // Beto: último pago válido 2026-08-10 (el anulado no cuenta) → 89 días; Ana: 2026-11-01 → 6 días. Orden: más antiguo primero.
    expect(rows[0]).toMatchObject({ 0: "Beto Paz", 3: "Ortodoncia", 6: "2026-08-10", 7: 89, 11: 2000 });
    expect(rows[1]).toMatchObject({ 0: "Ana Ruiz", 3: "Carilla de resina ×2", 4: "TRT-021", 7: 6, 8: "1 / 2", 11: 300 });
  });
  it("resumen por paciente con tramos de antigüedad y total", () => {
    expect(r.summary.rows[0]).toEqual(["Beto Paz", "22222222", "9992", 1, 2000, 0, 0, 2000, 0]);
    expect(r.summary.rows[1]).toEqual(["Ana Ruiz", "11111111", "9991", 1, 300, 300, 0, 0, 0]);
    expect(r.summary.total).toEqual(["Total", "", "", 2, 2300, 300, 0, 2000, 0]);
    expect(r.detail.table.total?.[11]).toBe(2300);
  });
  it("sin pagos, la antigüedad cuenta desde el alta; con más de 90 días cae en el último tramo", () => {
    const only = receivablesReport({ today: TODAY, patients, plans: { 2: plans[2] }, payments: [] });
    expect(only.detail.table.rows[0][7]).toBe(159); // 1 jun → 7 nov
    expect(only.summary.rows[0].slice(5)).toEqual([0, 0, 0, 3000 - 1000]);
  });
  it("un plan antiguo sin lista de tratamientos también cuenta, y sin deudas el reporte queda vacío", () => {
    const legacy: Record<number, TreatmentPlan> = { 1: { name: "Ortodoncia", total: 10, done: 2, price: 1000, paidBase: 400 } };
    expect(receivablesReport({ today: TODAY, patients, plans: legacy, payments: [] }).summary.total?.[4]).toBe(600);
    expect(receivablesReport({ today: TODAY, patients, plans: {}, payments: [] }).summary.rows).toEqual([]);
  });
  it("aparece entre los reportes de la pantalla", () => {
    const all = buildReports({ today: TODAY, period: 1, appts: [], payments, patients, doctors: [], plans });
    expect(all.reports.map((x) => x.id)).toContain("cxc");
    expect(all.reports.find((x) => x.id === "cxc")?.title).toBe("Detalles de cuentas por cobrar");
  });
});
