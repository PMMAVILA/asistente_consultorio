"use client";
import type { PatientFile } from "./clinical";
import { errText, getClient } from "./backend/client";
import { isRemote } from "./backend/config";
import { getCtx } from "./backend/sync";

/** Archivos del paciente: en modo remoto viven en el almacenamiento privado `patient-files` (solo el personal de la clínica los lee); en demo, en el navegador (IndexedDB). */
const BUCKET = "patient-files";
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", pdf: "application/pdf" };

const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
export const mimeOf = (name: string) => TYPES[extOf(name)] ?? "";
export const kindOf = (name: string): "image" | "pdf" | "other" => { const m = mimeOf(name); return m.startsWith("image/") ? "image" : m === "application/pdf" ? "pdf" : "other"; };
export const sizeLabel = (bytes: number) => (bytes / 1024 > 1024 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB");

/** Valida el archivo antes de guardarlo; devuelve el mensaje de error o null. */
export function checkPatientFile(f: { name: string; size: number }): string | null {
  if (!mimeOf(f.name)) return "Formato no permitido. Sube una foto (JPG, PNG, WebP) o un PDF";
  if (f.size > MAX_FILE_BYTES) return `El archivo pesa ${sizeLabel(f.size)} y el máximo es 15 MB`;
  if (f.size === 0) return "El archivo está vacío";
  return null;
}

// ───────── Demo: IndexedDB ─────────
const idb = () => new Promise<IDBDatabase>((res, rej) => {
  const o = indexedDB.open("da-files", 1);
  o.onupgradeneeded = () => o.result.createObjectStore("blobs");
  o.onsuccess = () => res(o.result);
  o.onerror = () => rej(o.error);
});
async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  return new Promise<T>((res, rej) => {
    const r = fn(db.transaction("blobs", mode).objectStore("blobs"));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export type SaveResult = { ok: true; path?: string } | { ok: false; error: string };

/** Guarda el contenido del archivo. En remoto devuelve la ruta del almacenamiento. */
export async function saveFileBlob(patientId: number, id: number, file: File): Promise<SaveResult> {
  const bad = checkPatientFile(file);
  if (bad) return { ok: false, error: bad };
  const c = getCtx();
  // En modo remoto nunca se guarda "en el navegador": sin sesión, el archivo no se subiría y quedaría solo el nombre.
  if (isRemote && !c) return { ok: false, error: "No hay sesión activa. Recarga la página, inicia sesión y vuelve a subir el archivo" };
  if (isRemote && c) {
    const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
    const path = `${c.clinicId}/${patientId}/${id}-${safe}`;
    const { error } = await getClient().storage.from(BUCKET).upload(path, file, { contentType: mimeOf(file.name), upsert: false });
    return error ? { ok: false, error: errText(error) } : { ok: true, path };
  }
  try {
    await idbDo("readwrite", (s) => s.put(file, "f" + id));
    return { ok: true };
  } catch {
    return { ok: false, error: "Este navegador no permite guardar archivos en modo demo" };
  }
}

/** ¿El archivo tiene contenido guardado? (los registros antiguos solo tienen nombre y tamaño; en demo, el contenido está en este navegador). */
export const hasContent = (f: PatientFile) => (isRemote ? !!f.path : true);

/** Contenido del archivo, o null si no se guardó (por ejemplo, registros antiguos que solo tienen el nombre). */
export async function loadFileBlob(f: PatientFile): Promise<Blob | null> {
  try {
    if (f.path && isRemote) {
      const { data, error } = await getClient().storage.from(BUCKET).download(f.path);
      return error ? null : data;
    }
    const b = await idbDo<Blob | undefined>("readonly", (s) => s.get("f" + f.id));
    return b ?? null;
  } catch {
    return null;
  }
}

export async function removeFileBlob(f: PatientFile): Promise<void> {
  try {
    if (f.path && isRemote) await getClient().storage.from(BUCKET).remove([f.path]);
    else await idbDo("readwrite", (s) => s.delete("f" + f.id));
  } catch { /* queda un archivo huérfano, pero el registro ya no se muestra */ }
}
