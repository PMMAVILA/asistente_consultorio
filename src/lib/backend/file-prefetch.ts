"use client";
/** Con el agente de Windows, copia al disco los archivos de pacientes (radiografías, PDF) para verlos sin internet. */
import { filesStore } from "../clinical";
import { getClient } from "./client";
import { agentBlobKeys, agentBlobPut, agentReady } from "./agent";
import { isOffline } from "./offline";

const BUCKET = "patient-files";
const MAX_PER_RUN = 300 * 1024 * 1024; // tope por pasada; el resto se copia en las siguientes
let running = false;

export async function prefetchPatientFiles(): Promise<void> {
  if (running || isOffline() || !(await agentReady())) return;
  running = true;
  try {
    const have = await agentBlobKeys();
    const todo = Object.values(filesStore.get()).flat().filter((f) => f.path && !have.has(f.path)).sort((a, b) => b.date.localeCompare(a.date));
    let bytes = 0;
    for (const f of todo) {
      if (isOffline() || bytes >= MAX_PER_RUN) break;
      try {
        const { data, error } = await getClient().storage.from(BUCKET).download(f.path!);
        if (error || !data) continue;
        await agentBlobPut(f.path!, data);
        bytes += data.size;
      } catch { /* sin conexión o archivo borrado: se reintenta en la próxima pasada */ }
    }
  } finally { running = false; }
}
