import QRCode from "qrcode";
import { computeTotals } from "./amount";
import type { AnyDocType, Issuer, Item } from "./types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const money = (n: number) => "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TITLE: Record<AnyDocType, string> = { "01": "FACTURA ELECTRÓNICA", "03": "BOLETA DE VENTA ELECTRÓNICA", "07": "NOTA DE CRÉDITO ELECTRÓNICA" };

export interface StoredDoc {
  doc_type: AnyDocType; serie: string; numero: number; issued_on: string; issued_time: string; total: number; igv: number;
  digest: string; customer_doc_type: string; customer_doc: string; customer_name: string; items: Item[]; status: string; env: string; ref_serie?: string | null; ref_numero?: number | null;
}

/** Cadena del QR según SUNAT: RUC|tipo|serie|número|IGV|total|fecha|tipo doc cliente|doc cliente| */
export const qrText = (ruc: string, d: StoredDoc) =>
  [ruc, d.doc_type, d.serie, d.numero, d.igv.toFixed(2), d.total.toFixed(2), d.issued_on, d.customer_doc_type, d.customer_doc].join("|") + "|";

/** Representación impresa (HTML para imprimir o guardar como PDF) con QR y hash de firma. */
export async function comprobanteHtml(issuer: Issuer, d: StoredDoc): Promise<string> {
  const qr = await QRCode.toString(qrText(issuer.ruc, d), { type: "svg", margin: 0, width: 110 });
  const { lines, totals } = computeTotals(d.items);
  const rows = lines.map((l) => `<tr><td style="text-align:center">${l.item.qty}</td><td>${esc(l.item.description)}${l.free && l.item.free ? `<div style="font-size:12px;color:#555">Entrega gratuita · valor referencial ${money(l.item.free.refUnitPrice)} c/u</div>` : ""}</td><td style="text-align:right">${money(l.item.unitPrice)}</td><td style="text-align:right">${money(l.free ? 0 : l.gross)}</td></tr>`).join("");
  const test = d.env === "beta" ? `<p style="color:#B42318;font-weight:700;text-align:center">DOCUMENTO DE PRUEBA · sin validez tributaria</p>` : "";
  const rejected = d.status !== "aceptado" ? `<p style="color:#B42318;font-weight:700;text-align:center">Comprobante ${esc(d.status)} por SUNAT</p>` : "";
  return `<!doctype html><meta charset="utf-8"><title>${d.serie}-${d.numero}</title>
<style>@media print{.noprint{display:none!important}}table{border-collapse:collapse}th,td{padding:6px 8px;vertical-align:top}th{font-size:12px;text-transform:uppercase;color:#555;border-bottom:2px solid #10241B;text-align:left}</style>
<body style="font-family:system-ui,sans-serif;padding:28px;max-width:720px;margin:auto;color:#10241B;font-size:14px">
<button class="noprint" onclick="window.print()" style="float:right;cursor:pointer;padding:10px 16px;border-radius:10px;border:0;background:#0A9A6B;color:#fff;font-weight:700">Imprimir</button>
${test}${rejected}
<div style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start"><div><h2 style="margin:0">${esc(issuer.nombreComercial ?? issuer.razonSocial)}</h2>${issuer.nombreComercial && issuer.nombreComercial !== issuer.razonSocial ? `<div>${esc(issuer.razonSocial)}</div>` : ""}${issuer.direccion ? `<div>${esc(issuer.direccion)}</div>` : ""}</div>
<div style="border:2px solid #10241B;padding:10px 16px;text-align:center"><div>R.U.C. ${issuer.ruc}</div><b>${TITLE[d.doc_type]}</b><div>${d.serie}-${String(d.numero).padStart(8, "0")}</div></div></div>
${d.doc_type === "07" && d.ref_serie ? `<p><b>Documento que modifica:</b> ${esc(d.ref_serie)}-${d.ref_numero} · anulación de la operación</p>` : ""}<p><b>Fecha de emisión:</b> ${d.issued_on} ${esc(d.issued_time)}<br><b>Cliente:</b> ${esc(d.customer_name)}${d.customer_doc && d.customer_doc !== "-" ? ` · ${d.customer_doc_type === "6" ? "RUC" : "DNI/Doc."} ${esc(d.customer_doc)}` : ""}</p>
<table style="width:100%"><thead><tr><th style="text-align:center">Cant.</th><th>Descripción</th><th style="text-align:right">P. unit.</th><th style="text-align:right">Importe</th></tr></thead><tbody>${rows}</tbody></table>
<table style="margin-left:auto;margin-top:8px"><tr><td>Op. gravada</td><td style="text-align:right">${money(totals.gravado)}</td></tr>${totals.exonerado ? `<tr><td>Op. exonerada</td><td style="text-align:right">${money(totals.exonerado)}</td></tr>` : ""}${totals.gratuito ? `<tr><td>Op. gratuitas</td><td style="text-align:right">${money(totals.gratuito)}</td></tr>` : ""}<tr><td>IGV 18%</td><td style="text-align:right">${money(totals.igv)}</td></tr><tr><td><b>Total</b></td><td style="text-align:right"><b>${money(totals.total)}</b></td></tr></table>
${totals.gratuito ? `<p style="font-weight:700;text-align:center">TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE</p>` : ""}
<div style="display:flex;gap:14px;align-items:center;margin-top:18px">${qr}<div style="font-size:12px;color:#555;word-break:break-all">Representación impresa de la ${TITLE[d.doc_type].toLowerCase()}.<br>Hash: ${esc(d.digest)}<br>Consulte su comprobante en sunat.gob.pe</div></div></body>`;
}
