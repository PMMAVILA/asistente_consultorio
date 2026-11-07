"use client";
import { decryptBackup } from "../backup-crypto";
import { type BackupData, downloadBackup } from "./backup";
import { errText, getClient } from "./client";

export type RestoreMode = "missing" | "overwrite";
export interface TableResult { inserted: number; updated: number; skipped: number; errors: string[] }
export interface RestoreResult { dry: boolean; tables: Record<string, TableResult> }

/** ¿El texto es un respaldo cifrado (necesita contraseña)? */
export function isEncryptedBackup(text: string): boolean {
  try { const j = JSON.parse(text); return !!j && typeof j === "object" && typeof j.alg === "string" && typeof j.data === "string"; } catch { return false; }
}

/** Lee y valida un archivo de respaldo (cifrado o no). Lanza un mensaje claro si no sirve. */
export async function parseBackupText(text: string, pass = ""): Promise<BackupData> {
  let json = text;
  if (isEncryptedBackup(text)) {
    if (!pass) throw new Error("Este respaldo está cifrado: escribe su contraseña");
    try { json = await decryptBackup(text, pass); } catch { throw new Error("La contraseña es incorrecta o el archivo está dañado"); }
  }
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new Error("El archivo no es un respaldo válido"); }
  const d = data as Partial<BackupData> | null;
  if (!d || d.app !== "DentAssist" || typeof d.tables !== "object" || !d.tables || !d.clinic || typeof (d.clinic as { id?: unknown }).id !== "string") throw new Error("El archivo no es un respaldo de DentAssist");
  return d as BackupData;
}

const MSG: Record<string, string> = {
  solo_admin: "Solo un administrador de la clínica a la que pertenece esta copia puede restaurarla",
  copia_invalida: "El archivo no es un respaldo válido",
  no_session: "Inicia sesión de nuevo para restaurar",
};

/** Simula (dry = true) o ejecuta la restauración. Nunca borra datos: solo agrega lo que falta y, en modo «overwrite», vuelve a poner la versión de la copia en lo que cambió. */
export async function runRestore(data: BackupData, mode: RestoreMode, withConfig: boolean, dry: boolean): Promise<RestoreResult> {
  const { data: res, error } = await getClient().rpc("restore_backup", { p_data: data, p_mode: mode, p_docs: withConfig, p_dry: dry });
  if (error) throw new Error(MSG[error.message] ?? errText(error));
  return res as RestoreResult;
}

/** Antes de restaurar de verdad se descarga una copia del estado actual, por si hace falta volver atrás. */
export const saveSafetyCopy = (pass: string) => downloadBackup(pass);

export const TABLE_LABEL: Record<string, string> = {
  patients: "Pacientes", appointments: "Citas", payments: "Cobros", patient_records: "Fichas clínicas (historia inicial, odontograma, plan)",
  clinical_notes: "Notas de historia clínica", expenses: "Egresos (compras)", patient_files: "Archivos registrados", outbox: "Mensajes", clinic_docs: "Configuración",
};
