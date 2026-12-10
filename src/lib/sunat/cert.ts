import { X509Certificate, createPrivateKey } from "node:crypto";
import forge from "node-forge";

export interface ParsedCert { keyPem: string; certPem: string; subject: string; expires: Date }

/** Lee un certificado .pfx/.p12 y devuelve la llave privada y el certificado en PEM. */
export function fromPfx(pfx: Buffer, password: string): ParsedCert {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfx.toString("binary"))), password);
  } catch {
    throw new Error("No se pudo abrir el certificado: revisa la contraseña o que sea un archivo .pfx/.p12");
  }
  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [];
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  const key = keyBags[0]?.key;
  if (!key || !certBags.length) throw new Error("El archivo no trae llave privada y certificado");
  const keyPem = forge.pki.privateKeyToPem(key);
  // El certificado propio es el que corresponde a la llave (el archivo puede traer también los de la cadena).
  for (const b of certBags) {
    if (!b.cert) continue;
    const certPem = forge.pki.certificateToPem(b.cert);
    try { return check(keyPem, certPem); } catch { /* probar el siguiente */ }
  }
  throw new Error("La llave privada no coincide con ningún certificado del archivo");
}

/** Valida un par llave/certificado en PEM: que coincidan y que no esté vencido. */
export function check(keyPem: string, certPem: string): ParsedCert {
  let cert: X509Certificate;
  try { cert = new X509Certificate(certPem); } catch { throw new Error("Certificado inválido"); }
  let priv;
  try { priv = createPrivateKey(keyPem); } catch { throw new Error("Llave privada inválida"); }
  if (!cert.checkPrivateKey(priv)) throw new Error("La llave privada no corresponde al certificado");
  const expires = new Date(cert.validTo);
  if (expires.getTime() < Date.now()) throw new Error(`El certificado venció el ${expires.toISOString().slice(0, 10)}`);
  return { keyPem, certPem, subject: cert.subject.replace(/\n/g, ", "), expires };
}
