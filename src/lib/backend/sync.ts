import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "../toast";
import { errText } from "./client";
import { defaultKV, isNetworkError, isOffline, saveStoreSnapshot, setConflicts, setMarks, setOffline, setQueueCounts } from "./offline";
import { flushUploads } from "./file-upload";
import { OFFLINE_WRITABLE, applyIds, changedIds, conflictIds, createQueue, pickRecords, splitIds } from "./queue";

export interface Ctx { db: SupabaseClient; clinicId: string }
export interface PublicSite { clinic?: { id: string; name: string; slug: string }; brand?: unknown; media?: unknown; doctors?: unknown; /** estado de la licencia: activa, gracia, vencida o suspendida */ license?: string }

/** Adaptador de un store con Supabase. `save` recibe el estado anterior y el nuevo y escribe solo la diferencia. */
export interface RemoteSpec<T> {
  tables: string[];
  load: (ctx: Ctx) => Promise<T>;
  save: (prev: T, next: T, ctx: Ctx) => Promise<void>;
  /** estado derivado del sitio público (visitantes sin sesión) */
  fromPublic?: (site: PublicSite) => T;
}

interface StoreHandle { hydrate: (v: unknown) => void; reset: () => void; seed?: (v: unknown) => void }

const specs = new Map<string, RemoteSpec<unknown>>();
const stores = new Map<string, StoreHandle>();
const pending = new Map<string, number>();
const version = new Map<string, number>();
const chains = new Map<string, Promise<void>>();
let ctx: Ctx | null = null;
/** Cambios hechos sin conexión (se guardan en el equipo hasta poder enviarlos). */
export let queue = createQueue(defaultKV);
/** Solo para pruebas: usa otro almacenamiento para la cola. */
export const useQueueStorage = (kv: Parameters<typeof createQueue>[0]) => { queue = createQueue(kv); };
let qUser: string | null = null;
/** Persona a la que pertenecen los cambios pendientes de este equipo. */
export const setQueueUser = (id: string | null) => { qUser = id; void updateQueueCounts(); };
export async function updateQueueCounts() {
  const c = qUser ? await queue.counts(qUser) : { queued: 0, failed: 0 };
  setQueueCounts(c.queued, c.failed);
  const pending = new Set<string>(), failed = new Set<string>();
  if (qUser) for (const e of (await queue.all()).filter((x) => x.userId === qUser)) for (const id of changedIds(e.base, e.latest)) { pending.add(`${e.name}:${id}`); if (e.error) failed.add(`${e.name}:${id}`); }
  setMarks(pending, failed);
}
async function enqueueChange(name: string, prev: unknown, next: unknown) {
  if (!qUser) return false;
  await queue.enqueue(name, qUser, prev, next);
  saveStoreSnapshot(name, next, 0); // la copia local ya incluye el cambio: al recargar sin conexión sigue viéndose
  await updateQueueCounts();
  return true;
}

export const defineSpec = <T,>(name: string, spec: RemoteSpec<T>) => void specs.set(name, spec as RemoteSpec<unknown>);
let lastSite: PublicSite | null = null;
/** Último sitio público conocido (no se borra al iniciar sesión). */
let publicCache: PublicSite | null = null;

/**
 * Registra un store. Los stores viven en módulos que se cargan por pantalla: uno que se registra después de iniciar
 * sesión (o de cargar el sitio público) se hidrata en el momento, no se queda vacío.
 */
export function registerStore(name: string, handle: StoreHandle) {
  stores.set(name, handle);
  const spec = specs.get(name);
  if (ctx) void refresh(name);
  else if (lastSite && spec?.fromPublic) (handle.seed ?? handle.hydrate)(spec.fromPublic(lastSite));
}

// ───────── Sitio público listo ─────────
let siteReady = false;
const readyListeners = new Set<() => void>();
const markReady = () => {
  if (siteReady) return;
  siteReady = true;
  readyListeners.forEach((l) => l());
};
/** ¿Ya hay datos reales del sitio (marca y medios)? Mientras no, el sitio público muestra una pantalla neutra en vez de los datos de ejemplo. */
export const useSiteReadyStore = {
  subscribe: (cb: () => void) => { readyListeners.add(cb); return () => void readyListeners.delete(cb); },
  get: () => siteReady,
};

/** Siembra los stores con el sitio traído por el servidor (antes del primer pintado). */
export function seedPublic(site: PublicSite) {
  lastSite = site;
  publicCache = site;
  for (const [name, spec] of specs) if (spec.fromPublic) { const h = stores.get(name); (h?.seed ?? h?.hydrate)?.(spec.fromPublic(site)); }
  markReady();
}
export const setCtx = (c: Ctx | null) => {
  ctx = c;
  if (c) { lastSite = null; markReady(); }
};
export const getCtx = () => ctx;

/** Recarga un store desde la base; se descarta si mientras tanto hubo cambios locales sin guardar. */
export async function refresh(name: string): Promise<void> {
  const spec = specs.get(name);
  const store = stores.get(name);
  if (!spec || !store || !ctx || isOffline()) return;
  const v0 = version.get(name) ?? 0;
  try {
    const value = await spec.load(ctx);
    if ((pending.get(name) ?? 0) === 0 && (version.get(name) ?? 0) === v0) { store.hydrate(value); saveStoreSnapshot(name, value); }
  } catch (e) {
    if (isNetworkError(e)) setOffline(true);
    else toast("No se pudo actualizar: " + errText(e));
  }
}

/** Pone en los stores los datos de la copia local (arranque sin conexión). */
export function hydrateAll(data: Record<string, unknown>) {
  for (const [name, value] of Object.entries(data)) stores.get(name)?.hydrate(value);
}

let flushing: Promise<void> | null = null;
/** Envía los cambios pendientes de esta persona. Se detiene si se cae la conexión; los que el servidor rechaza quedan marcados para revisión. */
/** Antes de enviar lo hecho sin conexión: si otra persona cambió en el servidor los mismos registros, se guarda una copia de lo suyo (clave `x:`) y se avisa. Gana lo último que se envía. */
async function noteConflicts(spec: { load: (c: Ctx) => Promise<unknown> }, e: { name: string; base: unknown; latest: unknown }, c: Ctx) {
  try {
    if (!changedIds(e.base, e.latest).length) return;
    const server = await spec.load(c);
    const ids = conflictIds(e.base, e.latest, server);
    if (!ids.length) return;
    await defaultKV().set(`x:${new Date().toISOString()}:${e.name}`, { at: new Date().toISOString(), store: e.name, ids, replaced: pickRecords(server, ids) });
    await updateConflictCount();
  } catch { /* si no se puede comprobar, se envía igual */ }
}
export async function updateConflictCount() { try { setConflicts((await defaultKV().keys()).filter((k) => k.startsWith("x:")).length); } catch { /* sin copia local */ } }
/** El usuario leyó el aviso: se borran las copias guardadas. */
export async function dismissConflicts() { try { const kv = defaultKV(); for (const k of await kv.keys()) if (k.startsWith("x:")) await kv.del(k); } finally { setConflicts(0); } }

export function flushQueue(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (!ctx || !qUser) return;
    await flushUploads(); // primero los archivos: los registros que los mencionan se envían después
    for (const e of (await queue.all()).filter((x) => x.userId === qUser)) {
      const spec = specs.get(e.name);
      if (!spec) continue;
      try {
        await noteConflicts(spec, e, ctx);
        await spec.save(e.base, e.latest, ctx);
        await queue.remove(e.name);
      } catch (err) {
        if (isNetworkError(err)) { setOffline(true); break; }
        // El servidor rechazó algo: en las listas se prueba registro por registro para que uno malo no frene a los demás.
        const ids = splitIds(e.base, e.latest);
        if (!ids || ids.length < 2) { await queue.setError(e.name, errText(err)); toast(`No se pudo enviar un cambio hecho sin conexión: ${errText(err)}`); continue; }
        const ok: string[] = []; let why = ""; let lost = false;
        for (const id of ids) {
          try { await spec.save(e.base, applyIds(e.base, e.latest, [id]), ctx); ok.push(id); } catch (e2) {
            if (isNetworkError(e2)) { lost = true; break; }
            why ||= errText(e2);
          }
        }
        if (ok.length === ids.length) await queue.remove(e.name);
        else { await queue.rebase(e.name, applyIds(e.base, e.latest, ok), lost ? undefined : why); if (!lost) toast(`${ids.length - ok.length} de ${ids.length} cambios hechos sin conexión no se pudieron enviar: ${why}`); }
        if (lost) { setOffline(true); break; }
      }
    }
    await updateQueueCounts();
    if (!isOffline()) void import("../sunat/pending").then((m) => m.flushPendingEmissions()).catch(() => {}); // comprobantes electrónicos pedidos sin internet
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Vuelve a intentar los cambios que el servidor había rechazado. */
export async function retryQueue() { await flushQueue(); await refreshAll(); }

/** Descarta los cambios rechazados (con confirmación en pantalla) y recarga esos datos desde el servidor. */
export async function discardFailed() {
  for (const e of (await queue.all()).filter((x) => x.userId === qUser && x.error)) { await queue.remove(e.name); void refresh(e.name); }
  await updateQueueCounts();
}

let lastAll = 0;
export const refreshAll = async () => {
  lastAll = Date.now();
  await Promise.all([...stores.keys()].map(refresh));
  void import("./file-prefetch").then((m) => m.prefetchPatientFiles()).catch(() => {}); // con el agente de Windows: copia los archivos de pacientes al disco
};

/** Recarga todo si pasaron al menos `gapMs` desde la última carga completa (al cambiar de módulo o volver a la pestaña). */
export const refreshIfStale = (gapMs = 2000) => (ctx && Date.now() - lastAll >= gapMs ? refreshAll() : Promise.resolve());
/** Vacía los stores; los que salen del sitio público conservan marca y medios (así no reaparecen los datos de ejemplo al entrar o salir). */
export const resetAll = () => stores.forEach((s, name) => {
  const spec = specs.get(name);
  if (publicCache && spec?.fromPublic) s.hydrate(spec.fromPublic(publicCache));
  else s.reset();
});

/** Encola el guardado de un cambio (en orden por store). Si falla, avisa y vuelve al estado del servidor. */
export function queueSave(name: string, prev: unknown, next: unknown) {
  const spec = specs.get(name);
  if (isOffline()) {
    if (OFFLINE_WRITABLE.has(name) && qUser) {
      void enqueueChange(name, prev, next).then(() => toast("Sin conexión: el cambio quedó guardado en este equipo y se enviará al volver el internet."));
      return;
    }
    // Lo demás, sin conexión, solo se consulta: el cambio se deshace para que no parezca guardado.
    stores.get(name)?.hydrate(prev);
    toast("Sin conexión: esto todavía no se puede modificar sin internet. El cambio no se guardó.");
    return;
  }
  if (!spec || !ctx) {
    toast("Sin sesión: el cambio no se guardó");
    void refresh(name);
    return;
  }
  const c = ctx;
  version.set(name, (version.get(name) ?? 0) + 1);
  pending.set(name, (pending.get(name) ?? 0) + 1);
  const run = (chains.get(name) ?? Promise.resolve()).then(async () => {
    try {
      await spec.save(prev, next, c);
    } catch (e) {
      if (isNetworkError(e)) {
        setOffline(true);
        if (OFFLINE_WRITABLE.has(name) && (await enqueueChange(name, prev, next))) toast("Se perdió la conexión: el cambio quedó guardado en este equipo y se enviará al volver el internet.");
        else toast("Se perdió la conexión: el cambio no se guardó. Vuelve a intentarlo cuando regrese.");
      } else toast(errText(e));
      version.set(name, (version.get(name) ?? 0) + 1);
    }
  });
  chains.set(
    name,
    run.finally(() => {
      const left = (pending.get(name) ?? 1) - 1;
      pending.set(name, left);
      if (left === 0) void refresh(name);
    }),
  );
}

/** Carga el sitio público (marca y medios) para visitantes sin sesión. */
export async function loadPublic(db: SupabaseClient, slug: string) {
  const { data, error } = await db.rpc("public_site", { p_slug: slug });
  if (error || !data) return markReady();
  const site = data as PublicSite;
  lastSite = site;
  publicCache = site;
  for (const [name, spec] of specs) if (spec.fromPublic) stores.get(name)?.hydrate(spec.fromPublic(site));
  markReady();
}

// ───────── Tiempo real ─────────
let channel: ReturnType<SupabaseClient["channel"]> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const dirty = new Set<string>();

export function startRealtime(c: Ctx) {
  stopRealtime(c.db);
  const tables = new Set([...specs.values()].flatMap((s) => s.tables));
  let ch = c.db.channel("clinic-" + c.clinicId);
  for (const table of tables) {
    ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `clinic_id=eq.${c.clinicId}` }, () => {
      dirty.add(table);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const t = new Set(dirty);
        dirty.clear();
        for (const [name, spec] of specs) if (spec.tables.some((x) => t.has(x))) void refresh(name);
      }, 350);
    });
  }
  channel = ch.subscribe();
}

export function stopRealtime(db: SupabaseClient) {
  clearTimeout(timer);
  dirty.clear();
  if (channel) void db.removeChannel(channel);
  channel = null;
}
