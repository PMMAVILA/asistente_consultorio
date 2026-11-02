import { describe, expect, it } from "vitest";
import { type PaymentAuditEntry, auditText } from "./backend/payment-audit";

const e = (x: Partial<PaymentAuditEntry>): PaymentAuditEntry => ({ id: 1, at: "2026-11-02T10:00:00Z", payment_id: 1, action: "corregido", old_amount: 900, new_amount: 266.67, old_method: "Efectivo", new_method: "Efectivo", by_name: "Ana", ...x });

describe("historial de cobros", () => {
  it("describe lo que cambió en cada movimiento", () => {
    expect(auditText(e({}))).toBe("Corrigió el pago (monto S/ 900.00 → S/ 266.67)");
    expect(auditText(e({ new_amount: 900, new_method: "Yape" }))).toBe("Corrigió el pago (método Efectivo → Yape)");
    expect(auditText(e({ action: "anulado", new_amount: 900 }))).toBe("Anuló el pago");
    expect(auditText(e({ action: "restablecido", new_amount: 900 }))).toBe("Restableció el pago");
    expect(auditText(e({ action: "eliminado", new_amount: null, new_method: null }))).toBe("Eliminó el pago de S/ 900.00");
  });
});
