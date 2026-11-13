import { defineStore } from "./store";

/**
 * Borrador del procedimiento de la sesión: se arma solo mientras se atiende (sesiones registradas del plan, materiales)
 * y suma las notas del médico escritas desde el plan de tratamiento. Al finalizar la atención se guarda en la historia
 * clínica como UN solo registro (automático + notas), así no se duplican comentarios.
 */
export interface DraftLine { itemId: string; name: string; no: number; total: number }
export interface SessionDraft { lines: DraftLine[]; /** nota del médico por tratamiento */ notes: Record<string, { name: string; text: string }>; materials: string[]; general: string }

export const emptyDraft = (): SessionDraft => ({ lines: [], notes: {}, materials: [], general: "" });
/** Borradores por paciente (en este equipo; se borran al guardar el procedimiento). */
export const sessionDraftStore = defineStore<Record<number, SessionDraft>>("da-session-draft-v1", () => ({}));

const upd = (pid: number, fn: (d: SessionDraft) => SessionDraft) =>
  sessionDraftStore.update((all) => ({ ...all, [pid]: fn(all[pid] ?? emptyDraft()) }));

/** Anota una sesión del plan realizada (sin duplicar la misma sesión del mismo tratamiento). */
export const recordSession = (pid: number, l: DraftLine) =>
  upd(pid, (d) => (d.lines.some((x) => x.itemId === l.itemId && x.no === l.no) ? d : { ...d, lines: [...d.lines, l] }));
export const unrecordSession = (pid: number, itemId: string, no: number) =>
  upd(pid, (d) => ({ ...d, lines: d.lines.filter((x) => !(x.itemId === itemId && x.no === no)) }));
export const setItemNote = (pid: number, itemId: string, name: string, text: string) =>
  upd(pid, (d) => ({ ...d, notes: { ...d.notes, [itemId]: { name, text } } }));
export const setGeneralNote = (pid: number, text: string) => upd(pid, (d) => ({ ...d, general: text }));
export const addMaterialsLine = (pid: number, text: string) => upd(pid, (d) => ({ ...d, materials: [...d.materials, text] }));
export const clearDraft = (pid: number) => sessionDraftStore.update((all) => { const { [pid]: _x, ...rest } = all; void _x; return rest; });

export const isEmptyDraft = (d?: SessionDraft) => !d || (!d.lines.length && !d.materials.length && !d.general.trim() && !Object.values(d.notes).some((n) => n.text.trim()));

/** Texto del procedimiento: lo automático (sesiones, materiales) más las notas del médico, en un solo registro. */
export function composeProcedure(d?: SessionDraft): string {
  if (!d) return "";
  const out: string[] = [];
  const seen = new Set<string>();
  for (const l of d.lines) {
    seen.add(l.itemId);
    const note = d.notes[l.itemId]?.text.trim();
    out.push(`• ${l.name} · sesión ${l.no} de ${l.total}${note ? `: ${note}` : ""}`);
  }
  for (const [id, n] of Object.entries(d.notes)) if (!seen.has(id) && n.text.trim()) out.push(`• ${n.name}: ${n.text.trim()}`);
  if (d.materials.length) out.push(`Materiales: ${d.materials.join("; ")}`);
  if (d.general.trim()) out.push(`Notas del médico: ${d.general.trim()}`);
  return out.join("\n");
}
