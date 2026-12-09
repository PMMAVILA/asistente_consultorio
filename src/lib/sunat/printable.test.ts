import { describe, expect, it } from "vitest";
import { comprobanteHtml, qrText, type StoredDoc } from "./printable";

const doc: StoredDoc = { doc_type: "03", serie: "B001", numero: 7, issued_on: "2026-12-09", issued_time: "10:00:00", total: 118, igv: 18, digest: "abc=", customer_doc_type: "1", customer_doc: "12345678", customer_name: "PACIENTE <X>", items: [{ description: "Limpieza", qty: 1, unitPrice: 118 }], status: "aceptado", env: "prod" };
const issuer = { ruc: "20000000001", razonSocial: "CONSULTORIO SAC" };

describe("comprobante impreso", () => {
  it("arma la cadena del QR de SUNAT", () => {
    expect(qrText(issuer.ruc, doc)).toBe("20000000001|03|B001|7|18.00|118.00|2026-12-09|1|12345678|");
  });
  it("incluye QR, hash y escapa el nombre", async () => {
    const html = await comprobanteHtml(issuer, doc);
    expect(html).toContain("<svg");
    expect(html).toContain("Hash: abc=");
    expect(html).toContain("PACIENTE &lt;X&gt;");
    expect(html).not.toContain("DOCUMENTO DE PRUEBA");
  });
  it("marca los documentos de prueba", async () => {
    expect(await comprobanteHtml(issuer, { ...doc, env: "beta" })).toContain("DOCUMENTO DE PRUEBA");
  });
});
