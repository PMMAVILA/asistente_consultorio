"use client";
import { errText, getClient } from "./client";

/** Límites del plan gratuito de Supabase (por proyecto). Si la clínica pasa a un plan de pago, se ajustan aquí. */
export const LIMITS = { files: 1024 ** 3, db: 500 * 1024 ** 2 };
/** Peso medio de una foto o radiografía ya comprimida, para estimar cuántas caben todavía. */
export const AVG_PHOTO = 700 * 1024;

export interface StorageStatus { files_bytes: number; files_count: number; media_bytes: number; db_bytes: number; conns?: number; max_conns?: number; active?: number; cache_hit?: number | null; top: { name: string; size: number }[] }

export async function fetchStorageStatus(): Promise<StorageStatus> {
  const { data, error } = await getClient().rpc("storage_status");
  if (error) throw new Error(error.message === "solo_admin" ? "Solo un administrador puede ver el estado del almacenamiento" : errText(error));
  const d = data as StorageStatus;
  return { ...d, files_bytes: Number(d.files_bytes), files_count: Number(d.files_count), media_bytes: Number(d.media_bytes), db_bytes: Number(d.db_bytes), ...(d.conns != null ? { conns: Number(d.conns), max_conns: Number(d.max_conns), active: Number(d.active), cache_hit: d.cache_hit == null ? null : Number(d.cache_hit) } : {}), top: (d.top ?? []).map((t) => ({ name: t.name, size: Number(t.size) })) };
}

export const fmtBytes = (n: number) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + " GB" : n >= 1024 ** 2 ? (n / 1024 ** 2).toFixed(1) + " MB" : Math.max(0, Math.round(n / 1024)) + " KB");

export type Level = "ok" | "warn" | "bad";
export const levelOf = (pct: number): Level => (pct >= 90 ? "bad" : pct >= 70 ? "warn" : "ok");

export interface Meter { key: "files" | "db" | "conns"; label: string; used: number; limit: number; pct: number; level: Level; left: number }

/** Los dos medidores con tope: archivos (documentos de pacientes + medios del sitio) y base de datos. */
export function meters(s: StorageStatus): Meter[] {
  const mk = (key: Meter["key"], label: string, used: number, limit: number): Meter => {
    const pct = Math.min(100, (used / limit) * 100);
    return { key, label, used, limit, pct, level: levelOf(pct), left: Math.max(0, limit - used) };
  };
  const out = [mk("files", "Almacenamiento de archivos", s.files_bytes + s.media_bytes, LIMITS.files), mk("db", "Base de datos", s.db_bytes, LIMITS.db)];
  // Conexiones abiertas a la base (la mayoría son de los servicios internos de Supabase): si se acercan al máximo, la app empieza a fallar.
  if (s.conns != null && s.max_conns) out.push(mk("conns", "Conexiones a la base de datos", s.conns, s.max_conns));
  return out;
}

/** Estado general (el peor de los medidores) y su mensaje para el administrador. */
export function overall(s: StorageStatus): { level: Level; text: string } {
  const ms = meters(s);
  const worst = ms.reduce((a, b) => (b.pct > a.pct ? b : a));
  if (worst.level === "bad") return { level: "bad", text: `${worst.label} al ${Math.round(worst.pct)} %: hay que liberar espacio o pasar a un plan mayor pronto.` };
  if (worst.level === "warn") return { level: "warn", text: `${worst.label} al ${Math.round(worst.pct)} %: conviene planificar más espacio.` };
  return { level: "ok", text: "Hay espacio de sobra por ahora." };
}
