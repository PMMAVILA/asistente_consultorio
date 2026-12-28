import { MULTI_TENANT } from "./config";
import { requestHost } from "./site-server";

const ENV_BASE = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

/** Dirección pública del sitio: en la plataforma, la del dominio de la visita; con un solo consultorio, la de la variable de entorno. */
export async function siteBase(): Promise<string> {
  if (!MULTI_TENANT) return ENV_BASE;
  const host = await requestHost();
  return host ? `https://${host}` : ENV_BASE;
}
