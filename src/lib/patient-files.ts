"use client";
import type { PatientFile } from "./clinical";
import { errText, getClient } from "./backend/client";
import { isRemote } from "./backend/config";
import { getCtx } from "./backend/sync";
import { agentBlobGet, agentBlobPut } from "./backend/agent";
import { isNetworkError, isOffline } from "./backend/offline";
import { queueUpload } from "./backend/file-upload";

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

// ───────── Compresión de imágenes ─────────
/** Lado mayor máximo tras comprimir: suficiente para leer una radiografía o una foto clínica en pantalla completa. */
export const MAX_SIDE = 2560;
const MIN_COMPRESS_BYTES = 300 * 1024;
export interface Compressed { file: File; before: number; after: number; changed: boolean }

/** Qué formato usar al comprimir: JPEG sigue siendo JPEG; PNG y WebP pasan a WebP (más liviano, mismo aspecto). Los PDF no se tocan. */
export function compressTarget(name: string): { mime: string; ext: string } | null {
  const e = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (e === "jpg" || e === "jpeg") return { mime: "image/jpeg", ext: e };
  if (e === "png" || e === "webp") return { mime: "image/webp", ext: "webp" };
  return null;
}
/** Medidas finales: se reduce solo si el lado mayor pasa de MAX_SIDE; nunca se agranda. */
export const scaledSize = (w: number, h: number, max = MAX_SIDE) => { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; };

/**
 * Reduce el peso de una foto o radiografía antes de guardarla (calidad alta, 0.85, y como máximo 2560 px de lado mayor).
 * Si no se logra ahorrar al menos un 15 %, o algo falla, se conserva el archivo original. Los PDF y archivos chicos no se tocan.
 */
export async function compressImage(file: File): Promise<Compressed> {
  const keep: Compressed = { file, before: file.size, after: file.size, changed: false };
  const tgt = compressTarget(file.name);
  if (!tgt || file.size < MIN_COMPRESS_BYTES || typeof createImageBitmap !== "function") return keep;
  try {
    const bmp = await createImageBitmap(file);
    const { w, h } = scaledSize(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return keep;
    if (tgt.mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, tgt.mime, 0.85));
    if (!blob || blob.type !== tgt.mime || blob.size > file.size * 0.85) return keep;
    const name = file.name.replace(/\.[a-z0-9]+$/i, "") + "." + tgt.ext;
    return { file: new File([blob], name, { type: tgt.mime }), before: file.size, after: blob.size, changed: true };
  } catch {
    return keep;
  }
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
export async function saveFileBlob(patientId: number | string, id: number, file: File): Promise<SaveResult> {
  const bad = checkPatientFile(file);
  if (bad) return { ok: false, error: bad };
  const c = getCtx();
  // En modo remoto nunca se guarda "en el navegador": sin sesión, el archivo no se subiría y quedaría solo el nombre.
  if (isRemote && !c) return { ok: false, error: "No hay sesión activa. Recarga la página, inicia sesión y vuelve a subir el archivo" };
  if (isRemote && c) {
    const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
    const path = `${c.clinicId}/${patientId}/${id}-${safe}`;
    // Sin internet (o si se corta al subir) el archivo queda guardado en el equipo y se sube al volver la conexión.
    const later = async (): Promise<SaveResult> => { const why = await queueUpload(path, file, mimeOf(file.name)); return why ? { ok: false, error: why } : { ok: true, path }; };
    if (isOffline()) return later();
    const { error } = await getClient().storage.from(BUCKET).upload(path, file, { contentType: mimeOf(file.name), upsert: false });
    if (error && isNetworkError(error)) return later();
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
      // Sin conexión (o si la descarga falla) se usa la copia que el agente guardó en el disco.
      if (!isOffline()) {
        try {
          const { data, error } = await getClient().storage.from(BUCKET).download(f.path);
          if (!error && data) { void agentBlobPut(f.path, data); return data; }
        } catch { /* se prueba con la copia local */ }
      }
      const copy = await agentBlobGet(f.path);
      return copy && copy.size ? new Blob([copy], { type: mimeOf(f.n) || copy.type }) : null;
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
