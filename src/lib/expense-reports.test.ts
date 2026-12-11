import { describe, expect, it } from "vitest";
import type { Expense } from "./expenses";
import type { Payment } from "./payments";
import { buildReports, expenseReports } from "./reports";

const ex = (id: number, date: string, kind: Expense["kind"], category: string, amount: number, extra: Partial<Expense> = {}): Expense => ({ id, date, at: date + "T15:00:00Z", kind, category, supplier: "Prov " + id, docType: "Factura", docNo: "F-" + id, concept: "c" + id, amount, method: "Efectivo", ...extra });
const pay = (id: number, at: string, amount: number): Payment => ({ id, no: "B-" + id, patient: "x", concept: "x", amount, method: "Efectivo", date: "", at });
const range = { from: "2026-11-01", to: "2026-11-30" };
const expenses = [
  ex(1, "2026-11-03", "servicio", "Alquiler", 1500),
  ex(2, "2026-11-10", "suministro", "Suministros", 300),
  ex(3, "2026-11-12", "suministro", "Suministros", 200),
  ex(4, "2026-11-15", "servicio", "Luz y agua", 100, { voided: true }), // anulada: no cuenta
  ex(5, "2026-10-28", "servicio", "Alquiler", 999), // fuera del periodo
];

describe("reportes de egresos", () => {
  const [egr, res] = expenseReports({ range, pays: [pay(1, "2026-11-05T15:00:00Z", 2000), pay(2, "2026-11-20T15:00:00Z", 500)], expenses });
  it("egresos por categoría: solo vigentes del periodo, ordenados y con porcentajes", () => {
    expect(egr.summary.rows).toEqual([["Alquiler", 1, 1500, 75], ["Suministros", 2, 500, 25]]);
    expect(egr.summary.total).toEqual(["Total", 3, 2000, 100]);
  });
  it("el detalle lista cada compra con su comprobante y el total", () => {
    expect(egr.detail.table.rows).toHaveLength(3);
    expect(egr.detail.table.rows[0].slice(0, 5)).toEqual(["2026-11-03", "Servicio o tercero", "Prov 1", "", "Factura F-1"]);
    expect(egr.detail.table.total?.[9]).toBe(2000);
  });
  it("ingresos vs egresos: resultado = cobrado − gastado, y los totales cuadran con las filas", () => {
    expect(res.summary.total).toEqual(["Total", 2500, 2000, 500]);
    const sum = (c: number) => res.summary.rows.reduce((n, r) => n + Number(r[c]), 0);
    expect([sum(1), sum(2), sum(3)]).toEqual([2500, 2000, 500]);
  });
  it("ingresos vs egresos es de caja: la compra al crédito cuenta cuando se paga, y la por pagar no", () => {
    const credit = [ex(10, "2026-10-25", "servicio", "Alquiler", 400, { due: "2026-11-30", paidOn: "2026-11-08" }), ex(11, "2026-11-04", "servicio", "Alquiler", 250, { due: "2026-12-10" })];
    const [egr2, res2] = expenseReports({ range, pays: [], expenses: credit });
    expect(res2.summary.total).toEqual(["Total", 0, 400, -400]);
    expect(egr2.summary.total?.[2]).toBe(250);
  });
  it("sin egresos, los reportes quedan vacíos y el resultado es el ingreso", () => {
    const [e0, r0] = expenseReports({ range, pays: [pay(1, "2026-11-05T15:00:00Z", 100)], expenses: [] });
    expect(e0.summary.rows).toEqual([]);
    expect(r0.summary.total).toEqual(["Total", 100, 0, 100]);
  });
  it("aparecen entre los reportes de la pantalla", () => {
    const all = buildReports({ today: "2026-11-20", period: 1, appts: [], payments: [], patients: [], doctors: [], expenses });
    expect(all.reports.map((x) => x.id)).toEqual(expect.arrayContaining(["egr", "res"]));
  });
});
