import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import { type SunatConfig, loadSunatConfig } from "@/lib/sunat/config";
import { serieFor } from "@/lib/sunat/series";
import { emissionStamp } from "@/lib/sunat/dates";
import { type Customer, type Item, SunatError, emitir } from "@/lib/sunat";

export const runtime = "nodejs";

interface Body { clinicId: string; type: "01" | "03"; paymentNo?: string; customer: Customer; items: Item[]; /** instante del cobro hecho sin internet: se usa como fecha de emisión si no pasaron más de 3 días */ issuedAt?: string }

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) return json({ error: "Sin sesión" }, 401);
  let body: Body;
  try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }

  // Todo corre con la sesión del usuario: las políticas RLS garantizan que solo emita para su clínica.
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return json({ error: "Sesión inválida" }, 401);
  // El plan del consultorio debe incluir la facturación electrónica y la licencia debe permitir cambios.
  const { data: lic, error: licErr } = await db.rpc("my_license", { p_clinic: body.clinicId });
  if (!licErr && lic) {
    const l = lic as { state?: string; modules?: string[] };
    if (l.state !== "activa" && l.state !== "gracia") return json({ error: "La licencia del consultorio no permite emitir comprobantes. Comunícate con DentAssist." }, 402);
    if (!(l.modules ?? []).includes("SUNAT")) return json({ error: "Tu plan no incluye la facturación electrónica SUNAT. Mejora tu plan para usarla." }, 402);
  }
  const cfg = await loadSunatConfig(db, body.clinicId);
  if (!cfg) return json({ error: "Falta configurar la facturación electrónica (Configuración → Facturación SUNAT)" }, 503);

  // Un solo envío a la vez por cobro: un doble clic o dos equipos no pueden emitir dos comprobantes por el mismo pago.
  if (body.paymentNo) {
    const { data: locked, error: lerr } = await db.rpc("sunat_lock_payment", { p_clinic: body.clinicId, p_payment_no: body.paymentNo });
    // PGRST202: la base aún no tiene la función (migración pendiente); se sigue sin el bloqueo para no frenar la emisión.
    if (lerr && lerr.code !== "PGRST202") return json({ error: "Sin acceso a esta clínica" }, 403);
    if (!lerr && locked !== true) return json({ error: "Este cobro ya se está enviando a SUNAT. Espera unos segundos y revisa la lista de comprobantes" }, 409);
  }
  try {
    return await emit(db, body, cfg, u.user.id);
  } finally {
    if (body.paymentNo) await db.rpc("sunat_unlock_payment", { p_clinic: body.clinicId, p_payment_no: body.paymentNo });
  }
}

async function emit(db: SupabaseClient, body: Body, cfg: SunatConfig, userId: string): Promise<Response> {
  if (body.paymentNo) {
    // Bloquea solo si hay un comprobante vigente: aceptado y sin nota de crédito aceptada que lo anule.
    const { data: prev } = await db.from("sunat_documents").select("serie, numero, doc_type, ref_serie, ref_numero").eq("clinic_id", body.clinicId).eq("payment_no", body.paymentNo).eq("status", "aceptado");
    const voided = new Set((prev ?? []).filter((d) => d.doc_type === "07").map((d) => `${d.ref_serie}-${d.ref_numero}`));
    const live = (prev ?? []).find((d) => d.doc_type !== "07" && !voided.has(`${d.serie}-${d.numero}`));
    if (live) return json({ error: `Esta cita ya tiene el comprobante ${live.serie}-${live.numero}` }, 409);
  }

  const serie = serieFor(body.type, cfg.cred.env);
  const { data: numero, error: nerr } = await db.rpc("sunat_next_number", { p_clinic: body.clinicId, p_serie: serie });
  if (nerr || typeof numero !== "number") return json({ error: "No se pudo reservar el correlativo" }, 403);

  const { date, time } = emissionStamp(Date.now(), body.issuedAt);
  const comp = { type: body.type, serie, numero, date, time, customer: body.customer, items: body.items };
  const key = { clinic_id: body.clinicId, serie, numero };
  const base = { ...key, doc_type: body.type, payment_no: body.paymentNo ?? null, customer_doc: body.customer.docNo, customer_name: body.customer.name, customer_doc_type: body.customer.docType, issued_on: date, issued_time: time, items: body.items, env: cfg.cred.env, created_by: userId };
  try {
    const r = await emitir(cfg.issuer, comp, cfg.cred);
    await db.from("sunat_documents").insert({ ...base, total: r.totals.total, igv: r.totals.igv, digest: r.digest, status: r.cdr.accepted ? "aceptado" : "rechazado", cdr_code: r.cdr.code, cdr_description: r.cdr.description, xml: r.xml, cdr_xml: r.cdr.xml });
    return json({ serie, numero, accepted: r.cdr.accepted, description: r.cdr.description, totals: r.totals, digest: r.digest });
  } catch (e) {
    if (e instanceof SunatError) {
      if (e.code === "VALIDATION") return json({ error: e.message }, 400);
      // 01xx = SUNAT rechazó usuario/clave/permisos antes de leer el comprobante: se devuelve el número y no se guarda nada.
      if (/^01\d\d$/.test(e.code)) {
        await db.rpc("sunat_release_number", { p_clinic: body.clinicId, p_serie: serie, p_numero: numero });
        return json({ error: e.message, code: e.code }, 422);
      }
      await db.from("sunat_documents").insert({ ...base, total: 0, status: "rechazado", cdr_code: e.code, cdr_description: e.message });
      return json({ error: e.message, code: e.code }, 422);
    }
    return json({ error: "No se pudo contactar a SUNAT; el correlativo quedó reservado, reintenta" }, 502);
  }
}
