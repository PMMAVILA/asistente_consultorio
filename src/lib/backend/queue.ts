import type { KV } from "./offline";

/**
 * Cola de cambios hechos sin conexión (etapa 3). Por cada store se guarda el estado de partida (`base`) y el último (`latest`):
 * al volver la conexión se envía la diferencia entre ambos, así que muchos cambios seguidos son un solo envío y repetirlo no duplica nada.
 */
export interface QEntry { name: string; userId: string; base: unknown; latest: unknown; since: string; count: number; error?: string }

/** Stores que se pueden modificar sin internet: notas clínicas y cobros (con lo que un cobro toca: planes, agenda y mensajes). */
export const OFFLINE_WRITABLE: ReadonlySet<string> = new Set(["notes", "payments", "plans", "agenda", "outbox", "files"]);

type Rec = { id?: unknown } & Record<string, unknown>;
const isRec = (x: unknown): x is Rec => !!x && typeof x === "object" && !Array.isArray(x);
const hasId = (x: unknown): x is Rec => isRec(x) && x.id !== undefined;

/** Ids de los registros que cambiaron entre dos estados de un store (recorre listas con `id`, objetos y diccionarios por paciente). */
export function changedIds(base: unknown, latest: unknown): string[] {
  const out = new Set<string>();
  const walk = (a: unknown, b: unknown) => {
    if (Array.isArray(a) || Array.isArray(b)) {
      const la = Array.isArray(a) ? a : [], lb = Array.isArray(b) ? b : [];
      if (![...la, ...lb].some(hasId)) return;
      const ma = new Map(la.filter(hasId).map((x) => [String(x.id), JSON.stringify(x)]));
      const mb = new Map(lb.filter(hasId).map((x) => [String(x.id), JSON.stringify(x)]));
      for (const [k, v] of mb) if (ma.get(k) !== v) out.add(k);
      for (const k of ma.keys()) if (!mb.has(k)) out.add(k);
      return;
    }
    if (isRec(a) || isRec(b)) for (const k of new Set([...Object.keys(isRec(a) ? a : {}), ...Object.keys(isRec(b) ? b : {})])) walk(isRec(a) ? a[k] : undefined, isRec(b) ? b[k] : undefined);
  };
  walk(base, latest);
  return [...out];
}

/** Ids que cambiaron en ambos lados desde el mismo punto de partida: lo hecho sin conexión (`latest`) y lo que otra persona cambió en el servidor (`server`). */
export const conflictIds = (base: unknown, latest: unknown, server: unknown): string[] => {
  const theirs = new Set(changedIds(base, server));
  return changedIds(base, latest).filter((id) => theirs.has(id));
};

/** Los registros (con `id`) de un estado cuyo id está en `ids`. */
export function pickRecords(state: unknown, ids: string[]): unknown[] {
  const want = new Set(ids), out: unknown[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) for (const x of v) { if (hasId(x) && want.has(String(x.id))) out.push(x); else walk(x); }
    else if (isRec(v)) for (const x of Object.values(v)) walk(x);
  };
  walk(state);
  return out;
}

const listOf = (v: unknown): Rec[] | null => (Array.isArray(v) ? (v as Rec[]) : isRec(v) && Array.isArray(v.appts) ? (v.appts as Rec[]) : null);
const withList = (v: unknown, list: Rec[]) => (Array.isArray(v) ? list : { ...(v as Rec), appts: list });

/** El estado de partida con solo algunos de los cambios aplicados (los de `ids`). Solo para listas (cobros, citas, mensajes). */
export function applyIds(base: unknown, latest: unknown, ids: string[]): unknown {
  const lb = listOf(base), ll = listOf(latest);
  if (!lb || !ll) return base;
  const out = lb.slice();
  for (const id of ids) {
    const i = out.findIndex((x) => String(x.id) === id), now = ll.find((x) => String(x.id) === id);
    if (now) { if (i >= 0) out[i] = now; else out.push(now); } else if (i >= 0) out.splice(i, 1);
  }
  return withList(base, out);
}
/** Los registros cambiados, uno por uno, si el store es una lista (para que uno rechazado no frene a los demás). */
export const splitIds = (base: unknown, latest: unknown): string[] | null => (listOf(base) && listOf(latest) ? changedIds(base, latest) : null);

export function createQueue(kv: () => KV) {
  const key = (name: string) => `q:${name}`;
  const safe = async <T,>(fn: () => Promise<T>, fb: T): Promise<T> => { try { return await fn(); } catch { return fb; } };
  const all = () => safe(async () => {
    const out: QEntry[] = [];
    for (const k of await kv().keys()) if (k.startsWith("q:")) { const v = (await kv().get(k)) as QEntry | undefined; if (v) out.push(v); }
    return out.sort((a, b) => a.since.localeCompare(b.since));
  }, [] as QEntry[]);
  return {
    all,
    /** Agrega un cambio: si el store ya tenía pendientes se conserva su estado de partida y se actualiza el último. */
    enqueue: (name: string, userId: string, prev: unknown, next: unknown) => safe(async () => {
      const cur = (await kv().get(key(name))) as QEntry | undefined;
      const e: QEntry = cur && cur.userId === userId
        ? { ...cur, latest: next, count: cur.count + 1, error: undefined }
        : { name, userId, base: prev, latest: next, since: new Date().toISOString(), count: 1 };
      await kv().set(key(name), e);
    }, undefined),
    /** Deja como pendiente solo lo que falta (lo ya enviado pasa a ser la partida). */
    rebase: (name: string, base: unknown, error?: string) => safe(async () => { const cur = (await kv().get(key(name))) as QEntry | undefined; if (cur) await kv().set(key(name), { ...cur, base, error }); }, undefined),
    remove: (name: string) => safe(() => kv().del(key(name)), undefined),
    setError: (name: string, error: string) => safe(async () => { const cur = (await kv().get(key(name))) as QEntry | undefined; if (cur) await kv().set(key(name), { ...cur, error }); }, undefined),
    /** Cuántos stores tienen cambios por enviar y cuántos de ellos fueron rechazados. */
    counts: async (userId: string) => { const l = (await all()).filter((e) => e.userId === userId); return { queued: l.length, failed: l.filter((e) => e.error).length }; },
  };
}
