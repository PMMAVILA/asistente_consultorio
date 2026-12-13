import { getClient } from "../backend/client";
import { getCtx } from "../backend/sync";

export interface DocRow { serie: string; numero: number; doc_type: string; customer_doc: string | null; customer_name: string | null; total: number; igv: number; issued_on: string | null; status: string; ref_serie: string | null; ref_numero: number | null; env: string; cdr_code: string | null; cdr_description: string | null }
export const DOC_NAME: Record<string, string> = { "01": "Factura", "03": "Boleta", "07": "Nota de crédito" };

/** Comprobantes emitidos en un mes (AAAA-MM) en el entorno indicado (las pruebas de SUNAT no se mezclan con los reales), del más antiguo al más reciente. */
export async function comprobantesDelMes(month: string, env: "beta" | "prod" = "prod"): Promise<DocRow[]> {
  const ctx = getCtx();
  if (!ctx) return [];
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const { data, error } = await getClient().from("sunat_documents").select("serie, numero, doc_type, customer_doc, customer_name, total, igv, issued_on, status, ref_serie, ref_numero, env, cdr_code, cdr_description").eq("clinic_id", ctx.clinicId).eq("env", env).gte("issued_on", from).lte("issued_on", to).order("issued_on").order("serie").order("numero");
  if (error) throw new Error(error.message);
  return ((data ?? []) as DocRow[]).map((d) => ({ ...d, total: Number(d.total), igv: Number(d.igv) }));
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Ventas aceptadas menos notas de crédito aceptadas. */
export function resumen(rows: DocRow[]) {
  const ok = rows.filter((d) => d.status === "aceptado");
  const ventas = r2(ok.filter((d) => d.doc_type !== "07").reduce((n, d) => n + d.total, 0));
  const notas = r2(ok.filter((d) => d.doc_type === "07").reduce((n, d) => n + d.total, 0));
  return { ventas, notas, neto: r2(ventas - notas), rechazados: rows.filter((d) => d.status === "rechazado").length };
}

/** Comprobante SUNAT vigente (serie-número) de cada cobro, por código de cita o número del cobro; lo anulado con nota de crédito no cuenta. */
export async function comprobantesPorCobro(): Promise<Record<string, string>> {
  const ctx = getCtx();
  if (!ctx) return {};
  const { data, error } = await getClient().from("sunat_documents").select("serie, numero, doc_type, payment_no, status, ref_serie, ref_numero").eq("clinic_id", ctx.clinicId).eq("env", "prod").eq("status", "aceptado").limit(5000);
  if (error) return {};
  const rows = (data ?? []) as { serie: string; numero: number; doc_type: string; payment_no: string | null; ref_serie: string | null; ref_numero: number | null }[];
  const anulados = new Set(rows.filter((d) => d.doc_type === "07").map((d) => `${d.ref_serie}-${d.ref_numero}`));
  const out: Record<string, string> = {};
  for (const d of rows) if (d.doc_type !== "07" && d.payment_no && !anulados.has(`${d.serie}-${d.numero}`)) out[d.payment_no] = `${d.serie}-${d.numero}`;
  return out;
}
