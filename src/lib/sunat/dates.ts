/** Fecha y hora de emisión (Lima, UTC-5, sin horario de verano) de un comprobante. */
export const MAX_DEFER_MS = 3 * 24 * 3600_000; // plazo máximo para emitir con la fecha original del cobro (3 días)

const lima = (ms: number) => { const d = new Date(ms - 5 * 3600_000).toISOString(); return { date: d.slice(0, 10), time: d.slice(11, 19) }; };

/** Si hay `issuedAt` (el cobro se hizo sin internet) y no pasaron más de 3 días, se emite con esa fecha; si no, con la de ahora. `deferred` indica que se usó la fecha original. */
export function emissionStamp(now: number, issuedAt?: string): { date: string; time: string; deferred: boolean } {
  const t = issuedAt ? Date.parse(issuedAt) : NaN;
  if (Number.isFinite(t) && t <= now + 60_000 && now - t <= MAX_DEFER_MS) return { ...lima(Math.min(t, now)), deferred: true };
  return { ...lima(now), deferred: false };
}
