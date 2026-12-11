import type { SupabaseClient } from "@supabase/supabase-js";
import { open } from "./vault";
import type { Credentials, Issuer } from "./types";

export interface SunatConfig { issuer: Issuer; cred: Credentials; source: "app" | "env" }

/** Configuración desde variables de entorno del servidor (nunca NEXT_PUBLIC_). Las llaves PEM van en base64. */
export function envConfig(): SunatConfig | null {
  const e = process.env;
  if (!e.SUNAT_RUC || !e.SUNAT_RAZON_SOCIAL || !e.SUNAT_SOL_USER || !e.SUNAT_SOL_PASS || !e.SUNAT_KEY_PEM_B64 || !e.SUNAT_CERT_PEM_B64) return null;
  const pem = (b64: string) => Buffer.from(b64, "base64").toString("utf8");
  return {
    source: "env",
    issuer: { ruc: e.SUNAT_RUC, razonSocial: e.SUNAT_RAZON_SOCIAL, nombreComercial: e.SUNAT_NOMBRE_COMERCIAL || undefined, direccion: e.SUNAT_DIRECCION || undefined },
    cred: { solUser: e.SUNAT_SOL_USER, solPass: e.SUNAT_SOL_PASS, keyPem: pem(e.SUNAT_KEY_PEM_B64), certPem: pem(e.SUNAT_CERT_PEM_B64), env: e.SUNAT_ENV === "prod" ? "prod" : "beta" },
  };
}

export interface StoredConfig {
  ruc: string | null; razon_social: string | null; nombre_comercial: string | null; direccion: string | null; env: "beta" | "prod";
  sol_user: string | null; sol_pass_enc: string | null; key_enc: string | null; cert_pem: string | null; cert_subject: string | null; cert_expires: string | null; updated_at: string | null;
}

/** Fila guardada desde la app (con los secretos cifrados) o null si no hay. */
export async function readStored(db: SupabaseClient, clinicId: string): Promise<StoredConfig | null> {
  const { data } = await db.rpc("sunat_read_config", { p_clinic: clinicId });
  return data && (data as StoredConfig).env ? (data as StoredConfig) : null;
}

/** Usuario de pruebas del servidor beta de SUNAT: en pruebas nunca se envía la clave SOL real. */
export const BETA_SOL = { user: "MODDATOS", pass: "moddatos" } as const;

/** Lo guardado desde la app manda; si está incompleto o no se puede descifrar, se usan las variables de entorno. */
export async function loadSunatConfig(db: SupabaseClient, clinicId: string): Promise<SunatConfig | null> {
  const s = await readStored(db, clinicId);
  const beta = s?.env === "beta";
  // En pruebas no hace falta la clave SOL real: basta el emisor y el certificado.
  if (s?.ruc && s.razon_social && s.key_enc && s.cert_pem && (beta || (s.sol_user && s.sol_pass_enc))) {
    try {
      return {
        source: "app",
        issuer: { ruc: s.ruc, razonSocial: s.razon_social, nombreComercial: s.nombre_comercial ?? undefined, direccion: s.direccion ?? undefined },
        cred: { solUser: beta ? BETA_SOL.user : s.sol_user!, solPass: beta ? BETA_SOL.pass : open(s.sol_pass_enc!), keyPem: open(s.key_enc), certPem: s.cert_pem, env: s.env },
      };
    } catch { /* llave de cifrado cambiada o faltante: se intenta con el entorno */ }
  }
  return envConfig();
}
