import { describe, expect, it } from "vitest";
import { type DocRow, resumen } from "./list";

const d = (doc_type: string, total: number, status = "aceptado"): DocRow => ({ serie: "B001", numero: 1, doc_type, customer_doc: null, customer_name: null, total, igv: 0, issued_on: "2026-12-01", status, ref_serie: null, ref_numero: null, env: "prod", cdr_code: null, cdr_description: null });
describe("resumen de comprobantes", () => {
  it("ventas menos notas, sin contar rechazados", () => {
    expect(resumen([d("03", 100), d("01", 50.5), d("07", 30), d("03", 999, "rechazado")])).toEqual({ ventas: 150.5, notas: 30, neto: 120.5, rechazados: 1 });
  });
});
