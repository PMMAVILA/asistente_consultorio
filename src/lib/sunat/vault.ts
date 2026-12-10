import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Cifrado AES-256-GCM de secretos (clave SOL, llave privada). La llave sale de SUNAT_ENC_KEY (32 bytes en base64). Solo servidor. */
function key(): Buffer {
  const k = process.env.SUNAT_ENC_KEY;
  const buf = k ? Buffer.from(k, "base64") : Buffer.alloc(0);
  if (buf.length !== 32) throw new Error("ENC_KEY");
  return buf;
}

export const vaultReady = () => { try { key(); return true; } catch { return false; } };

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(".");
}

export function open(sealed: string): string {
  const [v, iv, tag, ct] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("FORMAT");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
