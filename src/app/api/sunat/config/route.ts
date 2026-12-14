import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import { check, fromPfx } from "@/lib/sunat/cert";
import { envConfig, readStored } from "@/lib/sunat/config";
import { seal, vaultReady } from "@/lib/sunat/vault";

export const runtime = "nodejs";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const clientFor = (req: Request) => {
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) return null;
  return { token, db: createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } }) };
};

/** GET ?clinicId= → estado de la configuración (nunca devuelve la clave SOL ni la llave privada). */
export async function GET(req: Request) {
  const c = clientFor(req);
  if (!c) return json({ error: "Sin sesión" }, 401);
  const clinicId = new URL(req.url).searchParams.get("clinicId") ?? "";
  const { data: u } = await c.db.auth.getUser(c.token);
  if (!u.user) return json({ error: "Sesión inválida" }, 401);
  const s = await readStored(c.db, clinicId);
  const env = envConfig();
  return json({
    vaultReady: vaultReady(),
    stored: {
      ruc: s?.ruc ?? "", razonSocial: s?.razon_social ?? "", nombreComercial: s?.nombre_comercial ?? "", direccion: s?.direccion ?? "", env: s?.env ?? "beta",
      solUser: s?.sol_user ?? "", hasSolPass: Boolean(s?.sol_pass_enc), hasCert: Boolean(s?.key_enc && s?.cert_pem), certSubject: s?.cert_subject ?? "", certExpires: s?.cert_expires ?? null,
    },
    /** hay variables de entorno de respaldo en el servidor (se usan solo si lo guardado en la app está incompleto) */
    envFallback: Boolean(env),
  });
}

type Body =
  | { clinicId: string; action: "emisor"; ruc: string; razonSocial: string; nombreComercial?: string; direccion?: string; env: "beta" | "prod" }
  | { clinicId: string; action: "sol"; solUser: string; solPass: string }
  | { clinicId: string; action: "cert"; pfxB64?: string; password?: string; keyPem?: string; certPem?: string };

/** POST: guarda una parte de la configuración. Solo el administrador (lo exige la base de datos). */
export async function POST(req: Request) {
  const c = clientFor(req);
  if (!c) return json({ error: "Sin sesión" }, 401);
  // Límite de tamaño (un certificado .pfx pesa unos pocos KB) para no procesar cuerpos enormes.
  if (Number(req.headers.get("content-length") ?? 0) > 512 * 1024) return json({ error: "Archivo demasiado grande" }, 413);
  let b: Body;
  try { b = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }
  const { data: u } = await c.db.auth.getUser(c.token);
  if (!u.user) return json({ error: "Sesión inválida" }, 401);
  // Antes de descifrar o procesar nada: solo el administrador de esa clínica.
  const { data: isAdmin } = await c.db.rpc("sunat_can_void", { p_clinic: b.clinicId });
  if (isAdmin !== true) return json({ error: "Solo el administrador puede cambiar esta configuración" }, 403);

  let patch: Record<string, string | null>;
  try {
    if (b.action === "emisor") {
      if (!/^\d{11}$/.test(b.ruc)) return json({ error: "El RUC debe tener 11 dígitos" }, 400);
      if (!b.razonSocial?.trim() || b.razonSocial.trim().length < 2) return json({ error: "Falta la razón social" }, 400);
      if (b.env !== "beta" && b.env !== "prod") return json({ error: "Entorno inválido" }, 400);
      patch = { ruc: b.ruc, razon_social: b.razonSocial.trim(), nombre_comercial: b.nombreComercial?.trim() ?? "", direccion: b.direccion?.trim() ?? "", env: b.env };
    } else if (b.action === "sol") {
      if (!b.solUser?.trim() || !b.solPass) return json({ error: "Falta el usuario o la clave SOL" }, 400);
      patch = { sol_user: b.solUser.trim().toUpperCase(), sol_pass_enc: seal(b.solPass) };
    } else if (b.action === "cert") {
      const parsed = b.pfxB64 ? fromPfx(Buffer.from(b.pfxB64, "base64"), b.password ?? "") : check(b.keyPem ?? "", b.certPem ?? "");
      patch = { key_enc: seal(parsed.keyPem), cert_pem: parsed.certPem, cert_subject: parsed.subject.slice(0, 300), cert_expires: parsed.expires.toISOString() };
    } else return json({ error: "Acción inválida" }, 400);
  } catch (e) {
    const m = (e as Error).message;
    if (m === "ENC_KEY") return json({ error: "El servidor no tiene la llave de cifrado (SUNAT_ENC_KEY). Pídele al administrador técnico que la configure." }, 503);
    return json({ error: m }, 400);
  }

  const { error } = await c.db.rpc("sunat_save_config", { p_clinic: b.clinicId, p_patch: patch });
  if (error) return json({ error: /administrador/i.test(error.message) ? "Solo el administrador puede cambiar esta configuración" : "No se pudo guardar" }, 403);
  return json({ ok: true });
}
