import { signXml } from "./sign";
import { baseName, buildCreditNoteXml, buildInvoiceXml } from "./xml";
import { sendBill, zipXml } from "./soap";
import type { Comprobante, CreditNote, Credentials, EmitResult, Issuer } from "./types";

export * from "./types";
export { amountInWords, computeTotals } from "./amount";
export { buildInvoiceXml } from "./xml";

/** Genera, firma y envía una boleta o factura a SUNAT. Lanza SunatError si SUNAT la rechaza con un Fault. */
export async function emitir(issuer: Issuer, c: Comprobante, cred: Credentials, fetchFn?: typeof fetch): Promise<EmitResult> {
  const { xml: raw, totals } = buildInvoiceXml(issuer, c);
  const { xml, digest } = signXml(raw, cred.keyPem, cred.certPem);
  const name = baseName(issuer.ruc, c);
  const cdr = await sendBill(issuer.ruc, cred, name, zipXml(name, xml), fetchFn);
  return { fileName: name, xml, digest, totals, cdr };
}

/** Genera, firma y envía una nota de crédito (07) que anula un comprobante aceptado. */
export async function emitirNota(issuer: Issuer, n: CreditNote, cred: Credentials, fetchFn?: typeof fetch): Promise<EmitResult> {
  const { xml: raw, totals } = buildCreditNoteXml(issuer, n);
  const { xml, digest } = signXml(raw, cred.keyPem, cred.certPem);
  const name = baseName(issuer.ruc, { type: "07", serie: n.serie, numero: n.numero });
  const cdr = await sendBill(issuer.ruc, cred, name, zipXml(name, xml), fetchFn);
  return { fileName: name, xml, digest, totals, cdr };
}
