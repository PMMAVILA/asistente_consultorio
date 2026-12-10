import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import { loadSunatConfig } from "@/lib/sunat/config";
import { comprobanteHtml, type StoredDoc } from "@/lib/sunat/printable";

export const runtime = "nodejs";

/** GET ?clinicId=&serie=&numero= → HTML imprimible del comprobante (con la sesión del usuario en Authorization). */
export async function GET(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) return new Response("Sin sesión", { status: 401 });
  const q = new URL(req.url).searchParams;
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const cfg = await loadSunatConfig(db, q.get("clinicId") ?? "");
  if (!cfg) return new Response("Facturación electrónica sin configurar", { status: 503 });
  const { data } = await db.from("sunat_documents").select("*").eq("clinic_id", q.get("clinicId") ?? "").eq("serie", q.get("serie") ?? "").eq("numero", Number(q.get("numero"))).maybeSingle();
  if (!data || !data.digest) return new Response("Comprobante no encontrado", { status: 404 });
  const html = await comprobanteHtml(cfg.issuer, { ...data, total: Number(data.total), igv: Number(data.igv) } as StoredDoc);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
