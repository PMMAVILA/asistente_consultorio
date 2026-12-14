import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import { type SunatConfig, loadSunatConfig } from "@/lib/sunat/config";
import { serieFor } from "@/lib/sunat/series";
import { type Item, SunatError, emitirNota } from "@/lib/sunat";

export const runtime = "nodejs";

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Anula un comprobante aceptado emitiendo una nota de crédito (motivo 01) por el total. Solo el administrador (lo garantiza la política de la base). */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) return json({ error: "Sin sesión" }, 401);
  let body: { clinicId: string; serie: string; numero: number; description?: string };
  try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }

  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return json({ error: "Sesión inválida" }, 401);

  const cfg = await loadSunatConfig(db, body.clinicId);
  if (!cfg) return json({ error: "Falta configurar la facturación electrónica (Configuración → Facturación SUNAT)" }, 503);
  const { data: can } = await db.rpc("sunat_can_void", { p_clinic: body.clinicId });
  if (can !== true) return json({ error: "Solo el administrador puede anular comprobantes" }, 403);

  // Una sola anulación a la vez por comprobante (evita dos notas de crédito por el mismo documento).
  const lockKey = `nc:${body.serie}-${body.numero}`;
  const { data: locked, error: lerr } = await db.rpc("sunat_lock_payment", { p_clinic: body.clinicId, p_payment_no: lockKey });
  if (!lerr && locked !== true) return json({ error: "Esta anulación ya se está enviando a SUNAT. Espera unos segundos" }, 409);
  try {
    return await anular(db, body, cfg, u.user.id);
  } finally {
    if (!lerr) await db.rpc("sunat_unlock_payment", { p_clinic: body.clinicId, p_payment_no: lockKey });
  }
}

async function anular(db: SupabaseClient, body: { clinicId: string; serie: string; numero: number; description?: string }, cfg: SunatConfig, userId: string): Promise<Response> {
  const { data: orig } = await db.from("sunat_documents").select("*").eq("clinic_id", body.clinicId).eq("serie", body.serie).eq("numero", body.numero).maybeSingle();
  if (!orig || orig.status !== "aceptado" || orig.doc_type === "07") return json({ error: "Solo se puede anular una boleta o factura aceptada" }, 404);
  if (orig.env !== cfg.cred.env) return json({ error: orig.env === "beta" ? "Este comprobante es de pruebas: cambia el entorno a Pruebas para anularlo" : "Este comprobante es real: cambia el entorno a Producción para anularlo" }, 409);
  const { data: prev } = await db.from("sunat_documents").select("serie, numero").eq("clinic_id", body.clinicId).eq("ref_serie", orig.serie).eq("ref_numero", orig.numero).eq("status", "aceptado").limit(1);
  if (prev?.length) return json({ error: `Ya fue anulado con la nota ${prev[0].serie}-${prev[0].numero}` }, 409);

  const serie = serieFor(orig.doc_type, cfg.cred.env, true);
  const { data: numero, error: nerr } = await db.rpc("sunat_next_number", { p_clinic: body.clinicId, p_serie: serie });
  if (nerr || typeof numero !== "number") return json({ error: "No se pudo reservar el correlativo" }, 403);

  const d = new Date(Date.now() - 5 * 3600_000).toISOString();
  const [date, time] = [d.slice(0, 10), d.slice(11, 19)];
  const customer = { docType: orig.customer_doc_type, docNo: orig.customer_doc, name: orig.customer_name };
  const items = orig.items as Item[];
  const base = { clinic_id: body.clinicId, serie, numero, doc_type: "07", payment_no: orig.payment_no, customer_doc: orig.customer_doc, customer_name: orig.customer_name, customer_doc_type: orig.customer_doc_type, items, issued_on: date, issued_time: time, env: cfg.cred.env, created_by: userId, ref_serie: orig.serie, ref_numero: orig.numero, ref_type: orig.doc_type };
  try {
    const r = await emitirNota(cfg.issuer, { serie, numero, date, time, customer, items, ref: { type: orig.doc_type, serie: orig.serie, numero: orig.numero }, description: body.description?.slice(0, 250) }, cfg.cred);
    await db.from("sunat_documents").insert({ ...base, total: r.totals.total, igv: r.totals.igv, digest: r.digest, status: r.cdr.accepted ? "aceptado" : "rechazado", cdr_code: r.cdr.code, cdr_description: r.cdr.description, xml: r.xml, cdr_xml: r.cdr.xml });
    return json({ serie, numero, accepted: r.cdr.accepted, description: r.cdr.description });
  } catch (e) {
    if (e instanceof SunatError) {
      await db.from("sunat_documents").insert({ ...base, total: 0, status: "rechazado", cdr_code: e.code, cdr_description: e.message });
      return json({ error: e.message, code: e.code }, 422);
    }
    return json({ error: "No se pudo contactar a SUNAT; reintenta" }, 502);
  }
}
