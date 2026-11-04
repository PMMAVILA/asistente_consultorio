import { describe, expect, it } from "vitest";
import { receiptGroup, sessionReceiptHtml } from "./receipts";
import type { Payment } from "./payments";

const P = (concept: string): Payment => ({ id: "1", no: "B001-000142", patient: "X Y", concept, amount: 500, method: "Efectivo", date: "2026-11-02", at: "2026-11-02T20:52:00Z" } as unknown as Payment);

describe("comprobante: columna Cant.", () => {
  const html = (c: string) => sessionReceiptHtml(receiptGroup("B001-000142", [P(c)]), { clinic: "C", when: () => "w", day: () => "d" });
  it("separa «×2» del nombre", () => {
    const h = html("Carilla de resina ×2");
    expect(h).toContain("Cant.");
    expect(h).toContain("Carilla de resina</td><td style=\"text-align:center\">2</td>");
  });
  it("sin cantidad muestra 1", () => {
    expect(html("Limpieza")).toContain("Limpieza</td><td style=\"text-align:center\">1</td>");
  });
});

import { unitCostOf } from "./receipts";
describe("costo unitario con cantidad", () => {
  it("divide el precio del ítem entre la cantidad y no depende de las sesiones", () => {
    const plans = { 1: { name: "", total: 1, done: 0, price: 500, paidBase: 0, items: [{ id: "a", name: "Carilla de resina ×2", total: 1, done: 0, price: 500, paid: 0 }] } };
    const pay = { ...P("Carilla de resina ×2"), itemId: "a", patientId: 1, amount: 500 } as Payment;
    expect(unitCostOf(pay, plans, [])).toBe(250);
  });
});
