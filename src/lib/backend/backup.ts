"use client";
import { encryptBackup } from "../backup-crypto";
import { backupSheets } from "../backup-sheets";
import { getClient } from "./client";

type Row = Record<string, unknown>;

/** Tablas de la clínica que entran al respaldo (con el orden de lectura). No incluye nada de seguridad: claves, códigos ni suscripciones. */
const TABLES: [string, string[]][] = [
  ["patients", ["id"]], ["appointments", ["date", "slot"]], ["payments", ["id"]], ["patient_records", ["patient_id", "kind"]],
  ["clinical_notes", ["id"]], ["patient_files", ["id"]], ["outbox", ["id"]], ["staff", ["created_at"]], ["clinic_docs", ["key"]],
  // trazabilidad (quién corrigió o anuló qué) y contador de comprobantes
  ["payment_audit", ["id"]], ["clinical_note_audit", ["id"]], ["receipt_counters", ["clinic_id"]],
];
const PAGE = 1000;

export interface BackupData { app: "DentAssist"; version: 1; createdAt: string; clinic: Row | null; tables: Record<string, Row[]> }

async function clinicOf(): Promise<string> {
  const db = getClient();
  const uid = (await db.auth.getUser()).data.user?.id;
  const { data } = await db.from("staff").select("clinic_id").eq("user_id", uid ?? "").eq("active", true).eq("rol", "Administrador").limit(1).maybeSingle();
  if (!data?.clinic_id) throw new Error("Solo un administrador puede descargar el respaldo");
  return data.clinic_id as string;
}

/** Lee todas las tablas de la clínica (con las reglas de acceso del usuario). */
export async function collectBackup(onProgress?: (done: number, total: number) => void): Promise<BackupData> {
  const db = getClient();
  const clinicId = await clinicOf();
  const tables: Record<string, Row[]> = {};
  let n = 0;
  for (const [t, order] of TABLES) {
    const out: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = db.from(t).select("*").eq("clinic_id", clinicId);
      for (const o of order) q = q.order(o);
      const { data, error } = await q.range(from, from + PAGE - 1);
      if (error) throw new Error(`No se pudo leer «${t}»: ${error.message}`);
      out.push(...((data ?? []) as Row[]));
      if (!data || data.length < PAGE) break;
    }
    tables[t] = out;
    onProgress?.(++n, TABLES.length);
  }
  const { data: clinic } = await db.from("clinics").select("*").eq("id", clinicId).maybeSingle();
  return { app: "DentAssist", version: 1, createdAt: new Date().toISOString(), clinic: (clinic as Row | null) ?? null, tables };
}

const stamp = () => new Date().toISOString().slice(0, 10);
const download = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

/** Respaldo completo (JSON), cifrado si se indica una contraseña. Devuelve el resumen para mostrarlo. */
export async function downloadBackup(pass: string, onProgress?: (done: number, total: number) => void): Promise<{ file: string; counts: Record<string, number> }> {
  const data = await collectBackup(onProgress);
  const json = JSON.stringify(data);
  const body = pass ? await encryptBackup(json, pass) : json;
  const file = `respaldo-dentalmavila-${stamp()}${pass ? ".cifrado" : ""}.json`;
  download(new Blob([body], { type: "application/json" }), file);
  try { localStorage.setItem("da-last-backup", new Date().toISOString()); } catch { /* sin almacenamiento */ }
  return { file, counts: Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, v.length])) };
}

const sheet = (rows: Row[], cols: [string, string][]) => {
  const head = cols.map(([, h]) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#E6F4EC", textColor: "#0B4D2C" }));
  const body = rows.map((r) => cols.map(([k]) => { const v = r[k]; return typeof v === "number" ? { value: v, type: Number } : { value: Array.isArray(v) ? v.join(", ") : v == null ? "" : typeof v === "boolean" ? (v ? "Sí" : "No") : String(v), type: String }; }));
  return [head, ...body];
};

/** Libro de Excel legible (pacientes, historia clínica, historia inicial, odontograma, planes, citas, cobros, archivos, auditorías y personal). No se cifra: avisar a quien lo descarga. */
export async function downloadExcel(onProgress?: (done: number, total: number) => void): Promise<string> {
  const d = await collectBackup(onProgress);
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const w = (n: number) => ({ width: n });
  const sheets = backupSheets(d.tables).map((x) => ({ sheet: x.sheet, data: sheet(x.rows, x.cols.map(([k, h]) => [k, h] as [string, string])), columns: x.cols.map(([, , wd]) => w(wd)) }));
  const file = `datos-dentalmavila-${stamp()}.xlsx`;
  download(await writeXlsxFile(sheets).toBlob(), file);
  return file;
}

/** Resumen legible de lo que contiene una copia: lo importante (historia clínica, fichas, archivos) a la vista. */
export function countsText(c: Record<string, number> | null | undefined): string {
  if (!c) return "";
  const n = (k: string) => c[k] ?? 0;
  if (c.restaurados != null) return `${c.restaurados} recuperados, ${n("corregidos")} corregidos, ${n("omitidos")} omitidos`;
  const parts = [
    `${n("patients")} pacientes`, `${n("clinical_notes")} notas de historia clínica`, `${n("patient_records")} fichas clínicas (historia inicial, odontograma y plan)`,
    `${n("appointments")} citas`, `${n("payments")} cobros`, `${n("patient_files")} archivos registrados`,
  ];
  if (c.archivos != null) parts.push(`${c.archivos} archivos respaldados en Backblaze${c.archivos_nuevos ? ` (${c.archivos_nuevos} nuevos)` : ""}`);
  if (c.medios != null) parts.push(`${c.medios} medios del sitio respaldados${c.medios_nuevos ? ` (${c.medios_nuevos} nuevos)` : ""}`);
  if (c.medios_fallidos) parts.push(`${c.medios_fallidos} medios del sitio no se pudieron copiar (se reintentan mañana)`);
  if (c.archivos_pendientes) parts.push(`${c.archivos_pendientes} archivos pendientes (se copian en la próxima ejecución)`);
  if (c.archivos_fallidos) parts.push(`${c.archivos_fallidos} archivos no se pudieron copiar (se reintentan mañana)`);
  return parts.join(", ");
}

export const lastBackup = (): string | null => { try { return localStorage.getItem("da-last-backup"); } catch { return null; } };

export interface BackupRun { id: number; ran_at: string; ok: boolean; file: string | null; bytes: number | null; counts: Record<string, number> | null; error: string | null }

/** Últimas ejecuciones de la copia automática (solo las ve un administrador). */
export async function fetchRuns(limit = 10): Promise<BackupRun[]> {
  const { data } = await getClient().from("backup_runs").select("id, ran_at, ok, file, bytes, counts, error").order("ran_at", { ascending: false }).limit(limit);
  return (data ?? []) as BackupRun[];
}

/** Resumen para la lista: ¿la copia automática funciona y qué tan reciente es? */
export function runsStatus(runs: BackupRun[]): { badge: string; sub: string; tone: "ok" | "warn" | "bad" | "none" } {
  const last = runs[0];
  if (!last) return { badge: "Sin datos", sub: "Aún no se ejecutó ninguna copia automática", tone: "none" };
  const ok = runs.find((r) => r.ok);
  const hours = ok ? Math.round((Date.now() - new Date(ok.ran_at).getTime()) / 3_600_000) : null;
  const ago = hours === null ? "" : hours < 1 ? "hace menos de una hora" : hours < 48 ? `hace ${hours} h` : `hace ${Math.round(hours / 24)} días`;
  if (last.ok) return { badge: "Activa", sub: `Última copia ${ago}${last.bytes ? ` · ${(last.bytes / 1024).toFixed(0)} KB` : ""}`, tone: "ok" };
  return { badge: "Falló", sub: ok ? `La última exitosa fue ${ago}. Error: ${last.error ?? "desconocido"}` : `Sin copias exitosas. Error: ${last.error ?? "desconocido"}`, tone: "bad" };
}
