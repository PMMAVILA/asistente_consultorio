"use client";
/** Conexión con el agente de Windows de DentAssist (solo existe cuando la página se abre en http://localhost:<puerto>, servida por el agente).
 *  Si está, guarda la copia de datos, la cola de cambios y los archivos de pacientes en el disco del agente, no en el navegador. */
import type { KV } from "./offline";

const H = { "x-dentassist": "1" };
let ready: Promise<boolean> | null = null;

/** ¿Esta página la sirve el agente? (se consulta una vez) */
export function agentReady(): Promise<boolean> {
  if (typeof window === "undefined" || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return Promise.resolve(false);
  return (ready ??= fetch("/agent/ping", { headers: H, cache: "no-store" }).then((r) => r.ok, () => false));
}

const url = (store: "kv" | "blob", key?: string) => `/agent/${store}` + (key === undefined ? "" : `?k=${encodeURIComponent(key)}`);
const ok = async (p: Promise<Response>) => { const r = await p; if (!r.ok && r.status !== 404) throw new Error("agente " + r.status); return r; };

export function agentKV(): KV {
  return {
    async get(k) { const r = await ok(fetch(url("kv", k), { headers: H, cache: "no-store" })); return r.status === 404 ? undefined : JSON.parse(await r.text()); },
    async set(k, v) { await ok(fetch(url("kv", k), { method: "PUT", headers: H, body: JSON.stringify(v ?? null) })); },
    async keys() { return (await (await ok(fetch(url("kv"), { headers: H, cache: "no-store" }))).json()) as string[]; },
    async del(k) { await ok(fetch(url("kv", k), { method: "DELETE", headers: H })); },
    async clear() { await ok(fetch(url("kv"), { method: "DELETE", headers: H })); },
  };
}

/** KV que usa el disco del agente si existe y, si no, el respaldo (IndexedDB). Al detectar el agente por primera vez, pasa lo que había en el navegador (cola de cambios incluida). */
export function withAgent(fallback: () => KV): () => KV {
  let chosen: Promise<KV> | null = null;
  const pick = () => (chosen ??= (async () => {
    if (!(await agentReady())) return fallback();
    const a = agentKV();
    try {
      const old = fallback();
      const have = new Set(await a.keys());
      for (const k of await old.keys()) if (!have.has(k)) { const v = await old.get(k); if (v !== undefined) await a.set(k, v); }
      await old.clear();
    } catch { /* si el navegador no tiene copia previa, no hay nada que pasar */ }
    return a;
  })());
  return () => ({
    get: async (k) => (await pick()).get(k),
    set: async (k, v) => (await pick()).set(k, v),
    keys: async () => (await pick()).keys(),
    del: async (k) => (await pick()).del(k),
    clear: async () => (await pick()).clear(),
  });
}

// ───────── Archivos de pacientes guardados en el agente ─────────
export async function agentBlobGet(path: string): Promise<Blob | null> {
  if (!(await agentReady())) return null;
  try { const r = await fetch(url("blob", path), { headers: H, cache: "no-store" }); return r.ok ? await r.blob() : null; } catch { return null; }
}
/** Guarda un archivo en el disco del agente. Devuelve false si no hay agente o no se pudo guardar. */
export async function agentBlobPut(path: string, blob: Blob): Promise<boolean> {
  if (!(await agentReady())) return false;
  try { return (await fetch(url("blob", path), { method: "PUT", headers: H, body: blob })).ok; } catch { return false; }
}
export async function agentBlobKeys(): Promise<Set<string>> {
  if (!(await agentReady())) return new Set();
  try { return new Set((await (await fetch(url("blob"), { headers: H, cache: "no-store" })).json()) as string[]); } catch { return new Set(); }
}
