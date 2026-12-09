import type { Credentials, Issuer } from "./types";

/** Configuración desde variables de entorno del servidor (nunca NEXT_PUBLIC_). Las llaves PEM van en base64. */
export function sunatConfig(): { issuer: Issuer; cred: Credentials } | null {
  const e = process.env;
  if (!e.SUNAT_RUC || !e.SUNAT_RAZON_SOCIAL || !e.SUNAT_SOL_USER || !e.SUNAT_SOL_PASS || !e.SUNAT_KEY_PEM_B64 || !e.SUNAT_CERT_PEM_B64) return null;
  const pem = (b64: string) => Buffer.from(b64, "base64").toString("utf8");
  return {
    issuer: { ruc: e.SUNAT_RUC, razonSocial: e.SUNAT_RAZON_SOCIAL, nombreComercial: e.SUNAT_NOMBRE_COMERCIAL || undefined, direccion: e.SUNAT_DIRECCION || undefined },
    cred: { solUser: e.SUNAT_SOL_USER, solPass: e.SUNAT_SOL_PASS, keyPem: pem(e.SUNAT_KEY_PEM_B64), certPem: pem(e.SUNAT_CERT_PEM_B64), env: e.SUNAT_ENV === "prod" ? "prod" : "beta" },
  };
}
