import { cache } from "react";
import { headers } from "next/headers";
import { CLINIC_SLUG, MULTI_TENANT, PLATFORM_DOMAIN, PLATFORM_PANEL, SUPABASE_KEY, SUPABASE_URL, isRemote } from "./config";
import type { PublicSite } from "./sync";

const rpc = (fn: string, body: unknown, revalidate: number) =>
  fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    next: { revalidate },
    signal: AbortSignal.timeout(4000),
  });

/** Dominio de la visita (detrás de Vercel llega en x-forwarded-host). */
export async function requestHost(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().toLowerCase();
}

/**
 * Consultorio de esta visita. Con un solo consultorio es la variable de entorno; en la plataforma se resuelve por el dominio
 * (dominio propio o `<slug>.<dominio de la plataforma>`). Devuelve "" si el dominio no es de ningún consultorio.
 */
export const getClinicSlug = cache(async (): Promise<string> => {
  if (PLATFORM_PANEL) return ""; // el panel no pertenece a ninguna clínica
  if (!MULTI_TENANT) return CLINIC_SLUG;
  const host = await requestHost();
  if (!host) return CLINIC_SLUG;
  try {
    const r = await rpc("resolve_clinic_host", { p_host: host, p_base: PLATFORM_DOMAIN }, 60);
    const slug = r.ok ? ((await r.json()) as string | null) : null;
    return slug || CLINIC_SLUG;
  } catch {
    return CLINIC_SLUG;
  }
});

/**
 * Marca y medios de la clínica leídos en el servidor (se renueva cada 30 s): así la página llega ya con el nombre, los colores,
 * el favicon y el título reales, sin pasar antes por los datos de ejemplo. Devuelve null en modo demo o si no responde.
 */
/** Último sitio bueno de cada consultorio: si un refresco falla no se degrada la página a los datos genéricos (ni se mezcla con otro). */
const lastGood = new Map<string, PublicSite>();

export const getSite = cache(async (): Promise<PublicSite | null> => {
  if (!isRemote) return null;
  const slug = await getClinicSlug();
  if (!slug) return null;
  try {
    const r = await rpc("public_site", { p_slug: slug }, 30);
    if (!r.ok) return lastGood.get(slug) ?? null;
    const site = (await r.json()) as PublicSite | null;
    if (site && site.clinic) lastGood.set(slug, site);
    return lastGood.get(slug) ?? null;
  } catch {
    return lastGood.get(slug) ?? null;
  }
});

/** Favicon de reserva con el color y la inicial de la clínica (para que nunca aparezca el ícono de otro sitio). */
export function letterFavicon(name: string, color: string): string {
  const letter = (name.trim()[0] ?? "C").toUpperCase().replace(/[<>&"']/g, "C");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><text x="32" y="44" font-family="Arial,sans-serif" font-size="36" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
