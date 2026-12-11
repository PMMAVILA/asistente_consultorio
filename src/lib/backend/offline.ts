"use client";
import { useSyncExternalStore } from "react";

/**
 * Modo sin internet (etapas 1 y 2): detecta si hay conexión real, guarda en el dispositivo una copia de lo último cargado
 * (IndexedDB) y la devuelve al abrir la app sin conexión. La copia se borra al cerrar sesión.
 */
export interface OfflineState { offline: boolean; /** instante de la copia que se está mostrando (solo sin conexión) */ savedAt: string | null; /** true unos segundos tras recuperar la conexión */ back: boolean; /** cambios hechos sin conexión que aún no se enviaron */ queued: number; /** de esos, los que el servidor rechazó y esperan revisión */ failed: number; /** registros que otra persona había cambiado y se reemplazaron al enviar los cambios hechos sin conexión (aviso pendiente de leer) */ conflicts: number }
let state: OfflineState = { offline: false, savedAt: null, back: false, queued: 0, failed: 0, conflicts: 0 };
const listeners = new Set<() => void>();
const set = (s: OfflineState) => { state = s; listeners.forEach((l) => l()); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb); };
export const getOffline = () => state;
export const isOffline = () => state.offline;
export const useOffline = () => useSyncExternalStore(subscribe, () => state, () => state);

let reconnect: (() => void) | null = null;
/** Qué hacer al volver la conexión (la define la capa de sesión). */
export const onReconnect = (fn: (() => void) | null) => { reconnect = fn; };

// ───────── Registros pendientes de enviar (para marcarlos en pantalla) ─────────
interface Marks { pending: ReadonlySet<string>; failed: ReadonlySet<string> }
let marks: Marks = { pending: new Set(), failed: new Set() };
const markListeners = new Set<() => void>();
export function setMarks(pending: Set<string>, failed: Set<string>) { marks = { pending, failed }; markListeners.forEach((l) => l()); }
const markSub = (cb: () => void) => { markListeners.add(cb); return () => void markListeners.delete(cb); };
/** Función que dice si un registro (`store`, `id`) está pendiente de enviar o fue rechazado. */
export function usePendingMarks(): (store: string, id: number | string) => "" | "pending" | "failed" {
  const m = useSyncExternalStore(markSub, () => marks, () => marks);
  return (store, id) => (m.failed.has(`${store}:${id}`) ? "failed" : m.pending.has(`${store}:${id}`) ? "pending" : "");
}

export function setQueueCounts(queued: number, failed: number) { if (state.queued !== queued || state.failed !== failed) set({ ...state, queued, failed }); }

export function setConflicts(n: number) { if (state.conflicts !== n) set({ ...state, conflicts: n }); }

export function setOffline(offline: boolean, savedAt: string | null = state.savedAt) {
  const was = state.offline;
  if (was === offline && savedAt === state.savedAt) return;
  set({ ...state, offline, savedAt: offline ? savedAt : null, back: was && !offline });
  if (was && !offline) {
    reconnect?.();
    setTimeout(() => { if (!state.offline) set({ ...state, back: false }); }, 4000);
  }
}

/** ¿El error es de red (no hay conexión con el servidor)? */
export function isNetworkError(e: unknown): boolean {
  const x = e as { message?: string; name?: string } | null;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network/i.test(`${x?.name ?? ""} ${x?.message ?? ""}`);
}

/** Prueba real de conexión: pide una respuesta vacía al propio servidor. */
export async function ping(timeoutMs = 4000): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`/api/ping?t=${Date.now()}`, { cache: "no-store", signal: ctl.signal });
    return r.ok || r.status === 204;
  } catch { return false; } finally { clearTimeout(t); }
}

let watching = false;
let timer: ReturnType<typeof setInterval> | undefined;
/** Vigila la conexión: al cambiar el estado del navegador y cada 15 s con la pestaña visible. Se llama una vez. */
export function startConnectivityWatch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const check = async () => { setOffline(!(await ping())); };
  window.addEventListener("online", () => void check());
  window.addEventListener("offline", () => setOffline(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void check(); });
  timer = setInterval(() => { if (document.visibilityState === "visible") void check(); }, 15000);
}
export const stopConnectivityWatch = () => { clearInterval(timer); watching = false; };

import { withAgent } from "./agent";

// ───────── Copia local (disco del agente o IndexedDB) ─────────
export interface SnapshotMeta { userId: string; staffId: string; clinicId: string; email: string; savedAt: string }
export interface KV {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  keys(): Promise<string[]>;
  del(key: string): Promise<void>;
  clear(): Promise<void>;
}

function idbKV(): KV {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open("da-offline", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((res, rej) => { const rq = fn(db.transaction("kv", mode).objectStore("kv")); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
  };
  return {
    get: (k) => run("readonly", (s) => s.get(k)),
    set: async (k, v) => { await run("readwrite", (s) => s.put(v, k)); },
    keys: async () => (await run("readonly", (s) => s.getAllKeys())).map(String),
    del: async (k) => { await run("readwrite", (s) => s.delete(k)); },
    clear: async () => { await run("readwrite", (s) => s.clear()); },
  };
}

export function createSnapshots(kv: () => KV) {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const safe = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => { try { return await fn(); } catch { return fallback; } };
  return {
    /** Datos de quién es la copia (se guarda al entrar con conexión). */
    saveMeta: (m: Omit<SnapshotMeta, "savedAt">) => safe(() => kv().set("meta", { ...m, savedAt: new Date().toISOString() } satisfies SnapshotMeta), undefined),
    /** Guarda lo último cargado de un store (con una pequeña espera para agrupar cambios seguidos). */
    saveStore(name: string, value: unknown, wait = 400) {
      clearTimeout(pending.get(name));
      pending.set(name, setTimeout(() => {
        pending.delete(name);
        void safe(async () => { await kv().set(`s:${name}`, value); const m = (await kv().get("meta")) as SnapshotMeta | undefined; if (m) await kv().set("meta", { ...m, savedAt: new Date().toISOString() }); }, undefined);
      }, wait));
    },
    /** La copia del usuario indicado, o null si no hay o es de otra persona. */
    load: (userId: string) => safe(async () => {
      const meta = (await kv().get("meta")) as SnapshotMeta | undefined;
      if (!meta || meta.userId !== userId) return null;
      const data: Record<string, unknown> = {};
      for (const k of await kv().keys()) if (k.startsWith("s:")) data[k.slice(2)] = await kv().get(k);
      return Object.keys(data).length ? { meta, data } : null;
    }, null),
    /** Borra la copia (al cerrar sesión). Los cambios sin enviar (`q:`) , los comprobantes por emitir (`e:`), las copias de conflictos (`x:`) y los archivos por subir (`f:`) se conservan: son trabajo que aún no llegó al servidor. */
    clear() { pending.forEach((t) => clearTimeout(t)); pending.clear(); return safe(async () => { for (const k of await kv().keys()) if (!/^(q|e|x|f):/.test(k)) await kv().del(k); }, undefined); },
  };
}

const browserKV = (() => { let k: KV | undefined; return () => (k ??= idbKV()); })();
/** Con el agente de Windows, la copia vive en su disco; sin él, en el navegador (IndexedDB). */
export const defaultKV = withAgent(browserKV);
const snapshots = createSnapshots(defaultKV);
export const saveSnapshotMeta = snapshots.saveMeta;
export const saveStoreSnapshot = (name: string, value: unknown, wait?: number) => { if (typeof indexedDB !== "undefined") snapshots.saveStore(name, value, wait); };
export const loadSnapshot = snapshots.load;
export const clearSnapshots = () => (typeof indexedDB === "undefined" ? Promise.resolve() : snapshots.clear());
