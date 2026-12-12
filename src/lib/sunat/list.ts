import { getClient } from "../backend/client";
import { getCtx } from "../backend/sync";

export interface DocRow { serie: string; numero: number; doc_type: string; customer_doc: string | null; customer_name: string | null; total: number; igv: number; issued_on: string | null; status: string; ref_serie: string | null; ref_numero: number | null; env: string; cdr_code: string | null; cdr_description: string | null }
export const DOC_NAME: Record<string, string> = { "01": "Factura", "03": "Boleta", "07": "Nota de crédito" };

/** Comprobantes emitidos en un mes (AAAA-MM), del más antiguo al más reciente. */
export async function comprobantesDelMes(month: string): Promise<DocRow[]> {
  const ctx = getCtx();
  if (!ctx) return [];
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const { data, error } = await getClient().from("sunat_documents").select("serie, numero, doc_type, customer_doc, customer_name, total, igv, issued_on, status, ref_serie, ref_numero, env, cdr_code, cdr_description").eq("clinic_id", ctx.clinicId).gte("issued_on", from).lte("issued_on", to).order("issued_on").order("serie").order("numero");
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
