import type { KV } from "./offline";

/**
 * Cola de cambios hechos sin conexión (etapa 3). Por cada store se guarda el estado de partida (`base`) y el último (`latest`):
 * al volver la conexión se envía la diferencia entre ambos, así que muchos cambios seguidos son un solo envío y repetirlo no duplica nada.
 */
export interface QEntry { name: string; userId: string; base: unknown; latest: unknown; since: string; count: number; error?: string }

/** Stores que se pueden modificar sin internet: notas clínicas y cobros (con lo que un cobro toca: planes, agenda y mensajes). */
export const OFFLINE_WRITABLE: ReadonlySet<string> = new Set(["notes", "payments", "plans", "agenda", "outbox"]);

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
    remove: (name: string) => safe(() => kv().del(key(name)), undefined),
    setError: (name: string, error: string) => safe(async () => { const cur = (await kv().get(key(name))) as QEntry | undefined; if (cur) await kv().set(key(name), { ...cur, error }); }, undefined),
    /** Cuántos stores tienen cambios por enviar y cuántos de ellos fueron rechazados. */
    counts: async (userId: string) => { const l = (await all()).filter((e) => e.userId === userId); return { queued: l.length, failed: l.filter((e) => e.error).length }; },
  };
}
