"use client";
/** Archivos de pacientes subidos sin internet: el archivo queda en el disco del agente y se sube al volver la conexión. */
import { getClient } from "./client";
import { agentBlobGet, agentBlobPut, agentReady } from "./agent";
import { defaultKV, isNetworkError, isOffline } from "./offline";

const BUCKET = "patient-files";
export interface PendingUpload { path: string; type: string; at: string }
const key = (path: string) => "f:" + path;

/** Guarda el archivo para subirlo después. Devuelve un mensaje de error si este equipo no puede (sin agente). */
export async function queueUpload(path: string, file: Blob, type: string): Promise<string | null> {
  if (!(await agentReady())) return "Sin conexión a internet. Conéctate para subir archivos (sin internet solo se pueden subir con el agente de DentAssist instalado)";
  if (!(await agentBlobPut(path, file))) return "No se pudo guardar el archivo en este equipo";
  await defaultKV().set(key(path), { path, type, at: new Date().toISOString() } satisfies PendingUpload);
  return null;
}

/** Sube los archivos pendientes. Se detiene si se cae la red; los que Supabase rechaza por otra causa se reintentan en la próxima vuelta. */
let busy: Promise<void> | null = null;
export function flushUploads(): Promise<void> {
  if (busy) return busy;
  busy = (async () => {
    if (isOffline()) return;
    const kv = defaultKV();
    for (const k of (await kv.keys()).filter((x) => x.startsWith("f:"))) {
      const p = (await kv.get(k)) as PendingUpload | undefined;
      if (!p) continue;
      const blob = await agentBlobGet(p.path);
      if (!blob) { await kv.del(k); continue; } // la copia local ya no existe: no hay qué subir
      const { error } = await getClient().storage.from(BUCKET).upload(p.path, new Blob([blob], { type: p.type }), { contentType: p.type, upsert: false });
      if (!error || /already exists|Duplicate/i.test(error.message ?? "")) await kv.del(k);
      else if (isNetworkError(error)) break;
    }
  })().catch(() => {}).finally(() => { busy = null; });
  return busy;
}
