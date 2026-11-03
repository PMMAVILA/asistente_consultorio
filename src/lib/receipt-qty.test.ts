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
