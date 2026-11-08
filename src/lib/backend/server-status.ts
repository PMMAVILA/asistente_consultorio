"use client";
import { errText, getClient } from "./client";

/** Lo que el servidor físico informa cada 5 minutos (ver public/servidor/reportar-estado.sh). Todo es opcional: una versión vieja puede omitir campos. */
export interface ServerPayload {
  v?: number; host?: string; up?: number; load1?: number;
  mem_total?: number; mem_avail?: number; swap_total?: number; swap_free?: number; temp?: number;
  root?: { total: number; used: number; free: number; pct: number; ro: boolean };
  bak?: { dir: string; dev: string; total: number; used: number; free: number; pct: number };
  disk_errors?: number; timer?: string; timer_name?: string;
  backup?: { estado: string; ultima: string; revision: string; copias: number; docs: number } | null;
}
export interface ServerRow { id: number; name: string; created_at: string; last_seen: string | null; payload: ServerPayload | null }

export type Level = "ok" | "warn" | "bad" | "none";
export interface Check { key: string; label: string; value: string; level: Level }

const MIN = 60_000;
/** Avisa cada 5 min: con 12 min sin noticias ya se perdió más de un aviso. */
export const ONLINE_MS = 12 * MIN;
export const STALE_MS = 60 * MIN;
/** Pasado este tiempo sin avisos, el administrador ve una alerta en Inicio. */
export const ALERT_MS = 15 * MIN;

/** Servidores que dejaron de avisar hace más de 15 minutos (los que nunca avisaron no cuentan). */
export const silentServers = (rows: ServerRow[], now = Date.now()): ServerRow[] =>
  rows.filter((r) => r.last_seen && now - new Date(r.last_seen).getTime() > ALERT_MS);

export const worst = (a: Level, b: Level): Level => { const o: Level[] = ["none", "ok", "warn", "bad"]; return o.indexOf(b) > o.indexOf(a) ? b : a; };

export function ago(ms: number): string {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 1) return "hace menos de un minuto";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}
export function upText(sec: number): string {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}
const kb = (n: number) => { const b = n * 1024; return b >= 1024 ** 4 ? (b / 1024 ** 4).toFixed(2) + " TB" : b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1) + " GB" : Math.round(b / 1024 ** 2) + " MB"; };
const pctLevel = (p: number): Level => (p >= 90 ? "bad" : p >= 70 ? "warn" : "ok");

/** ¿El servidor está avisando? Depende de hace cuánto llegó el último aviso. */
export function presence(lastSeen: string | null, now = Date.now()): { level: Level; text: string; badge: string } {
  if (!lastSeen) return { level: "none", text: "Aún no avisó. Si ya lo instalaste, espera unos minutos.", badge: "Sin avisos" };
  const age = now - new Date(lastSeen).getTime();
  if (age <= ONLINE_MS) return { level: "ok", text: `En línea · último aviso ${ago(age)}`, badge: "En línea" };
  if (age <= STALE_MS) return { level: "warn", text: `Sin señal ${ago(age)}: puede estar reiniciando o sin internet`, badge: "Sin señal" };
  return { level: "bad", text: `Sin señal ${ago(age)}: está apagado, sin internet o dejó de avisar`, badge: "Caído" };
}

/** Revisiones del último aviso, cada una con su semáforo. */
export function serverChecks(p: ServerPayload | null): Check[] {
  if (!p) return [];
  const out: Check[] = [];
  const add = (key: string, label: string, value: string, level: Level) => out.push({ key, label, value, level });
  if (p.backup === undefined || p.backup === null) add("backup", "Última descarga de copias", "Sin información: aún no se ejecutó la descarga", "warn");
  else {
    const e = String(p.backup.estado).toUpperCase();
    add("backup", "Última descarga de copias", `${e === "OK" ? "Correcta" : e === "AVISO" ? "Con aviso" : e === "FALLO" ? "Falló" : p.backup.estado} · ${p.backup.ultima || "sin copia"}`, e === "OK" ? "ok" : e === "AVISO" ? "warn" : "bad");
  }
  if (p.timer !== undefined && p.timer !== "no-configurado") {
    const t = p.timer;
    // Los avisos anteriores a la corrección mandaban «inactive» también cuando la descarga nunca se había instalado.
    const [txt, lvl]: [string, Level] = t === "active" ? [`Activa${p.timer_name ? ` · ${p.timer_name}` : ""}`, "ok"] : t === "no-instalada" ? [`No se encontró el temporizador${p.timer_name ? ` «${p.timer_name}»` : ""}: revisa su nombre`, "warn"] : t === "failed" ? ["Falló la última vez que corrió", "bad"] : t === "inactive" ? ["No activa (puede que aún no esté instalada)", "warn"] : [`Estado: ${t}`, "warn"];
    add("timer", "Descarga programada (04:00)", txt, lvl);
  }
  if (p.disk_errors !== undefined) add("errors", "Errores de disco (24 h)", p.disk_errors === 0 ? "Ninguno" : `${p.disk_errors} avisos del sistema`, p.disk_errors === 0 ? "ok" : "bad");
  if (p.root) add("ro", "Disco del sistema", p.root.ro ? "En SOLO LECTURA: el disco se desconectó" : "Lectura y escritura", p.root.ro ? "bad" : "ok");
  if (p.root) add("root", "Espacio del sistema", `${p.root.pct} % usado · libres ${kb(p.root.free)}`, pctLevel(p.root.pct));
  if (p.bak && p.bak.total > 0) add("bak", "Espacio de las copias", `${p.bak.pct} % usado · libres ${kb(p.bak.free)}`, pctLevel(p.bak.pct));
  if (p.mem_total) { const used = Math.round((1 - (p.mem_avail ?? 0) / p.mem_total) * 100); add("mem", "Memoria", `${used} % en uso de ${kb(p.mem_total)}`, used >= 93 ? "bad" : used >= 85 ? "warn" : "ok"); }
  if (p.temp !== undefined) add("temp", "Temperatura", p.temp > 0 ? `${p.temp} °C` : "Sin sensor", p.temp >= 85 ? "bad" : p.temp >= 75 ? "warn" : p.temp > 0 ? "ok" : "none");
  if (p.up !== undefined) add("up", "Encendido desde hace", upText(p.up), "none");
  return out;
}

/** Estado general: el peor entre «¿avisa?» y cada revisión. */
export function overallLevel(row: ServerRow, now = Date.now()): Level {
  return serverChecks(row.payload).reduce<Level>((acc, c) => worst(acc, c.level), presence(row.last_seen, now).level);
}

export async function fetchServers(): Promise<ServerRow[]> {
  const { data, error } = await getClient().from("servers").select("id, name, created_at, last_seen, payload").order("id");
  if (error) throw new Error(errText(error));
  return (data ?? []) as ServerRow[];
}

const MSG: Record<string, string> = { solo_admin: "Solo un administrador puede conectar servidores", limite_servidores: "Ya hay 3 servidores conectados: quita uno primero", nombre_invalido: "Escribe un nombre (hasta 60 letras)" };

/** Crea el token de un servidor nuevo. Se muestra una sola vez: no se puede leer de nuevo. */
export async function createServerToken(name: string): Promise<string> {
  const { data, error } = await getClient().rpc("create_server_token", { p_name: name });
  if (error) throw new Error(MSG[error.message] ?? errText(error));
  return data as string;
}
export async function revokeServer(id: number): Promise<void> {
  const { error } = await getClient().rpc("revoke_server", { p_id: id });
  if (error) throw new Error(errText(error));
}

/** Órdenes para instalar el aviso en el servidor (el token se pega cuando el programa lo pide). */
export function installCommands(o: { supaUrl: string; supaKey: string; base: string }): string[] {
  return [
    `curl -fsSL ${o.base}/servidor/instalar-reporte.sh -o instalar-reporte.sh`,
    "less instalar-reporte.sh",
    `sudo SUPA_URL=${o.supaUrl} SUPA_KEY=${o.supaKey} BASE=${o.base} bash instalar-reporte.sh`,
  ];
}
