import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { amountInWords, buildInvoiceXml, computeTotals, emitir, emitirNota, type Comprobante, type Credentials, type Issuer } from "./index";
import { buildCreditNoteXml } from "./xml";
import { parseResponse } from "./soap";
import { zipSync } from "fflate";

const issuer: Issuer = { ruc: process.env.SUNAT_BETA_RUC ?? "20000000001", razonSocial: "CONSULTORIO DE PRUEBA SAC" };
const boleta: Comprobante = {
  type: "03", serie: "B001", numero: 1, date: "2026-12-09", time: "10:00:00",
  customer: { docType: "1", docNo: "12345678", name: "PACIENTE PRUEBA" },
  items: [{ description: "Limpieza dental", qty: 1, unitPrice: 118 }],
};

function selfSigned() {
  const dir = mkdtempSync(path.join(tmpdir(), "sunat-"));
  execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=PRUEBA" 2>/dev/null`, { cwd: dir });
  return { keyPem: readFileSync(path.join(dir, "key.pem"), "utf8"), certPem: readFileSync(path.join(dir, "cert.pem"), "utf8") };
}

describe("montos", () => {
  it("calcula IGV incluido en el precio", () => {
    const { totals } = computeTotals(boleta.items);
    expect(totals).toEqual({ gravado: 100, exonerado: 0, inafecto: 0, igv: 18, total: 118, gratuito: 0, igvGratuito: 0 });
  });
  it("mezcla gravado y exonerado", () => {
    const { totals } = computeTotals([{ description: "a", qty: 1, unitPrice: 118 }, { description: "b", qty: 2, unitPrice: 50, afectacion: "20" }]);
    expect(totals.total).toBe(218);
    expect(totals.exonerado).toBe(100);
  });
  it("monto en letras", () => {
    expect(amountInWords(118)).toBe("CIENTO DIECIOCHO CON 00/100 SOLES");
    expect(amountInWords(21.5)).toBe("VEINTIUN CON 50/100 SOLES");
    expect(amountInWords(1500)).toBe("MIL QUINIENTOS CON 00/100 SOLES");
    expect(amountInWords(100)).toBe("CIEN CON 00/100 SOLES");
    expect(amountInWords(2000.05)).toBe("DOS MIL CON 05/100 SOLES");
  });
});

const canasta = { description: "Canasta Navideña", qty: 1, unitPrice: 0, unit: "NIU", free: { code: "16" as const, refUnitPrice: 118 } };
const gratis: Comprobante = { ...boleta, customer: { docType: "1", docNo: "12345678", name: "COLABORADOR PRUEBA" }, items: [canasta] };

describe("entrega gratuita", () => {
  it("no suma al total y lleva su valor referencial aparte", () => {
    const { totals } = computeTotals([canasta, boleta.items[0]]);
    expect(totals).toEqual({ gravado: 100, exonerado: 0, inafecto: 0, igv: 18, total: 118, gratuito: 100, igvGratuito: 18 });
    expect(computeTotals([{ ...canasta, free: { code: "37" as const, refUnitPrice: 50 } }]).totals).toMatchObject({ gratuito: 50, igvGratuito: 0, total: 0 });
  });
  it("arma el XML con el tributo 9996, el motivo, el precio referencial y la leyenda 1002", () => {
    const { xml } = buildInvoiceXml(issuer, gratis);
    expect(xml).toContain('<cbc:Note languageLocaleID="1002">TRANSFERENCIA GRATUITA');
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>16</cbc:TaxExemptionReasonCode><cac:TaxScheme><cbc:ID>9996</cbc:ID><cbc:Name>GRA</cbc:Name>");
    expect(xml).toContain('<cbc:PriceAmount currencyID="PEN">100.00</cbc:PriceAmount><cbc:PriceTypeCode>02</cbc:PriceTypeCode>');
    expect(xml).toContain('<cac:Price><cbc:PriceAmount currencyID="PEN">0.00</cbc:PriceAmount></cac:Price>');
    expect(xml).toContain('<cbc:PayableAmount currencyID="PEN">0.00</cbc:PayableAmount>');
    expect(xml).toContain("CERO CON 00/100 SOLES");
  });
  it("exige el valor referencial y no deja un ítem a S/ 0 sin marcarlo como gratuito", () => {
    expect(() => buildInvoiceXml(issuer, { ...gratis, items: [{ ...canasta, free: { code: "16", refUnitPrice: 0 } }] })).toThrow(/valor referencial/);
    expect(() => buildInvoiceXml(issuer, { ...gratis, items: [{ description: "Canasta", qty: 1, unitPrice: 0 }] })).toThrow(/entrega gratuita/);
    expect(() => buildInvoiceXml(issuer, { ...gratis, items: [{ ...canasta, unitPrice: 10 }] })).toThrow(/S\/ 0/);
  });
});

describe("xml", () => {
  it("genera la boleta con serie-correlativo y total", () => {
    const { xml } = buildInvoiceXml(issuer, boleta);
    expect(xml).toContain("<cbc:ID>B001-1</cbc:ID>");
    expect(xml).toContain('<cbc:PayableAmount currencyID="PEN">118.00</cbc:PayableAmount>');
  });
  it("rechaza factura sin RUC de cliente", () => {
    expect(() => buildInvoiceXml(issuer, { ...boleta, type: "01", serie: "F001" })).toThrow(/RUC/);
  });
  it("escapa caracteres especiales", () => {
    const { xml } = buildInvoiceXml(issuer, { ...boleta, items: [{ description: "A & B <x>", qty: 1, unitPrice: 10 }] });
    expect(xml).toContain("A &amp; B &lt;x&gt;");
  });
});

describe("respuesta SOAP", () => {
  it("lee el CDR aceptado", () => {
    const cdr = `<ar:ApplicationResponse xmlns:ar="x" xmlns:cbc="y"><cac:DocumentResponse><cac:Response><cbc:ResponseCode>0</cbc:ResponseCode><cbc:Description>La Factura numero B001-1, ha sido aceptada</cbc:Description></cac:Response></cac:DocumentResponse></ar:ApplicationResponse>`;
    const zip = Buffer.from(zipSync({ "R-x.xml": new TextEncoder().encode(cdr) })).toString("base64");
    const r = parseResponse(`<S:Envelope><S:Body><br:sendBillResponse><applicationResponse>${zip}</applicationResponse></br:sendBillResponse></S:Body></S:Envelope>`);
    expect(r.accepted).toBe(true);
    expect(r.description).toContain("aceptada");
  });
  it("convierte un Fault en SunatError con el código", () => {
    expect(() => parseResponse(`<S:Envelope><S:Body><S:Fault><faultcode>soap-env:Client.0151</faultcode><faultstring>El nombre del archivo XML no es correcto</faultstring></S:Fault></S:Body></S:Envelope>`))
      .toThrow(/nombre del archivo/);
  });
});

// Prueba real contra el beta de SUNAT: SUNAT_BETA=1 npx vitest run src/lib/sunat
describe.skipIf(!process.env.SUNAT_BETA)("beta SUNAT", () => {
  const cred: Credentials = { solUser: "MODDATOS", solPass: "moddatos", env: "beta", ...selfSigned() };
  const n = Math.floor(Date.now() / 1000) % 90_000_000;
  it("acepta una boleta", async () => {
    const r = await emitir(issuer, { ...boleta, numero: n }, cred);
    console.log("BOLETA", r.cdr.code, r.cdr.description);
    expect(r.cdr.accepted).toBe(true);
  }, 60_000);
  it("acepta boletas de entrega gratuita (gravada, inafecta y mezclada con un cobro) y su nota de crédito", async () => {
    const m = n + 2;
    const r1 = await emitir(issuer, { ...gratis, numero: m }, cred);
    console.log("GRATUITA 16", r1.cdr.code, r1.cdr.description);
    const r2 = await emitir(issuer, { ...gratis, numero: m + 1, items: [{ ...canasta, description: "Pavo navideño", free: { code: "37", refUnitPrice: 80 } }] }, cred);
    console.log("GRATUITA 37", r2.cdr.code, r2.cdr.description);
    const r3 = await emitir(issuer, { ...gratis, numero: m + 2, items: [boleta.items[0], canasta] }, cred);
    console.log("MIXTA", r3.cdr.code, r3.cdr.description);
    const nc = await emitirNota(issuer, { serie: "BC01", numero: m, date: boleta.date, time: boleta.time, customer: gratis.customer, items: gratis.items, ref: { type: "03", serie: "B001", numero: m } }, cred);
    console.log("NC GRATUITA", nc.cdr.code, nc.cdr.description);
    expect([r1, r2, r3, nc].every((r) => r.cdr.accepted)).toBe(true);
  }, 120_000);
  it("acepta una factura", async () => {
    const r = await emitir(issuer, { ...boleta, type: "01", serie: "F001", numero: n, customer: { docType: "6", docNo: "20100070970", name: "CLIENTE SAC" } }, cred);
    console.log("FACTURA", r.cdr.code, r.cdr.description);
    expect(r.cdr.accepted).toBe(true);
  }, 60_000);
  it("acepta nota de crédito de una boleta y de una factura", async () => {
    const m = n + 1;
    const fac = { ...boleta, type: "01" as const, serie: "F001", numero: m, customer: { docType: "6" as const, docNo: "20100070970", name: "CLIENTE SAC" } };
    await emitir(issuer, { ...boleta, numero: m }, cred);
    await emitir(issuer, fac, cred);
    const rb = await emitirNota(issuer, { serie: "BC01", numero: m, date: boleta.date, time: boleta.time, customer: boleta.customer, items: boleta.items, ref: { type: "03", serie: "B001", numero: m } }, cred);
    console.log("NC BOLETA", rb.cdr.code, rb.cdr.description);
    const rf = await emitirNota(issuer, { serie: "FC01", numero: m, date: boleta.date, time: boleta.time, customer: fac.customer, items: fac.items, ref: { type: "01", serie: "F001", numero: m } }, cred);
    console.log("NC FACTURA", rf.cdr.code, rf.cdr.description);
    expect(rb.cdr.accepted && rf.cdr.accepted).toBe(true);
  }, 90_000);
});

describe("nota de crédito", () => {
  it("exige serie coherente con el comprobante afectado", () => {
    expect(() => buildCreditNoteXml(issuer, { serie: "B001", numero: 1, date: "2026-12-09", time: "10:00:00", customer: boleta.customer, items: boleta.items, ref: { type: "01", serie: "F001", numero: 1 } })).toThrow(/F###/);
  });
});
