/** Verificación de la contraseña en el propio equipo, para poder entrar sin internet.
 *  Se guarda solo una huella (PBKDF2-SHA256 con sal propia), nunca la contraseña. Se crea al iniciar sesión con internet. */
const ITER = 150_000;
export interface Verifier { userId: string; email: string; salt: string; hash: string; iter: number }

const toB64 = (b: ArrayBuffer | Uint8Array) => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return toB64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256));
}

export const verifierKey = (email: string) => "auth:" + email.trim().toLowerCase();

export async function makeVerifier(email: string, userId: string, password: string): Promise<Verifier> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { userId, email: email.trim().toLowerCase(), salt: toB64(salt), hash: await derive(password, salt, ITER), iter: ITER };
}

export async function checkPassword(v: Verifier, password: string): Promise<boolean> {
  const got = await derive(password, fromB64(v.salt), v.iter);
  if (got.length !== v.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ v.hash.charCodeAt(i);
  return diff === 0;
}
