import { signXml } from "./sign";
import { baseName, buildInvoiceXml } from "./xml";
import { sendBill, zipXml } from "./soap";
import type { Comprobante, Credentials, EmitResult, Issuer } from "./types";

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
