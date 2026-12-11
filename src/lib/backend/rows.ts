import type { Appt, ApptStatus } from "../agenda";
import type { ClinicalNote, PatientFile } from "../clinical";
import type { OutboxItem } from "../outbox";
import type { Patient } from "../patients";
import type { Expense, ExpenseLine } from "../expenses";
import type { PayMethod, Payment } from "../payments";

/** Conversores entre los modelos de la app y las filas de Supabase (todo bigint viaja como número: caben en 2^53). */
export interface Row { [k: string]: unknown }

export const patientToRow = (c: string, p: Patient): Row => ({ clinic_id: c, id: p.id, name: p.name, dni: p.dni, phone: p.phone, email: p.email ?? null, web: !!p.web, alerts: p.alerts });
export const rowToPatient = (r: Row): Patient => ({ id: Number(r.id), name: r.name as string, dni: (r.dni as string) ?? "", phone: (r.phone as string) ?? "", ...(r.email ? { email: r.email as string } : {}), ...(r.web ? { web: true } : {}), alerts: (r.alerts as string[]) ?? [] });

export const apptToRow = (c: string, a: Appt): Row => ({ clinic_id: c, id: a.id, date: a.date, doctor_id: a.doc, slot: a.slot, dur: a.dur, patient_name: a.p, service: a.s, status: a.st, web: !!a.web, notes: a.notes ?? null, dni: a.dni ?? null, phone: a.phone ?? null, started_at: a.t0 ?? null, ended_at: a.t1 ?? null });
export const rowToAppt = (r: Row): Appt => ({
  id: Number(r.id), date: r.date as string, doc: Number(r.doctor_id), slot: Number(r.slot), dur: Number(r.dur), p: r.patient_name as string, s: r.service as string, st: r.status as ApptStatus,
  ...(r.web ? { web: true } : {}), ...(r.notes ? { notes: r.notes as string } : {}), ...(r.dni ? { dni: r.dni as string } : {}), ...(r.phone ? { phone: r.phone as string } : {}), ...(r.public_token ? { token: r.public_token as string } : {}), ...(r.started_at ? { t0: r.started_at as string } : {}), ...(r.ended_at ? { t1: r.ended_at as string } : {}),
});

export const paymentToRow = (c: string, p: Payment): Row => ({ clinic_id: c, id: p.id, no: p.no, appt_id: p.apptId ?? null, patient: p.patient, concept: p.concept, amount: p.amount, method: p.method, label: p.date, at: p.at, voided: !!p.voided, item_id: p.itemId ?? null, patient_id: p.patientId ?? null });
export const rowToPayment = (r: Row): Payment => ({ id: Number(r.id), no: r.no as string, ...(r.appt_id != null ? { apptId: Number(r.appt_id) } : {}), patient: r.patient as string, concept: r.concept as string, amount: Number(r.amount), method: r.method as PayMethod, date: (r.label as string) ?? "", at: r.at as string, ...(r.voided ? { voided: true } : {}), ...(r.item_id ? { itemId: r.item_id as string } : {}), ...(r.patient_id != null ? { patientId: Number(r.patient_id) } : {}) });

export const expenseToRow = (c: string, e: Expense): Row => ({ clinic_id: c, id: e.id, date: e.date, at: e.at, kind: e.kind, category: e.category, supplier: e.supplier, ruc: e.ruc ?? null, doc_type: e.docType, doc_no: e.docNo ?? null, concept: e.concept, lines: e.lines ?? null, amount: e.amount, method: e.method, note: e.note ?? null, voided: !!e.voided, car: e.car ?? null, due: e.due ?? null, paid_on: e.paidOn ?? null });
export const rowToExpense = (r: Row): Expense => ({ id: Number(r.id), date: r.date as string, at: r.at as string, kind: r.kind as Expense["kind"], category: r.category as string, supplier: r.supplier as string, ...(r.ruc ? { ruc: r.ruc as string } : {}), docType: r.doc_type as Expense["docType"], ...(r.doc_no ? { docNo: r.doc_no as string } : {}), concept: r.concept as string, ...(r.lines ? { lines: r.lines as ExpenseLine[] } : {}), amount: Number(r.amount), method: r.method as PayMethod, ...(r.note ? { note: r.note as string } : {}), ...(r.voided ? { voided: true } : {}), ...(r.car ? { car: r.car as string } : {}), ...(r.by_name ? { by: r.by_name as string } : {}), ...(r.due ? { due: String(r.due).slice(0, 10) } : {}), ...(r.paid_on ? { paidOn: String(r.paid_on).slice(0, 10) } : {}) });

export const outboxToRow = (c: string, o: OutboxItem): Row => ({ clinic_id: c, id: o.id, kind: o.kind, channel: o.channel, patient: o.patient, phone: o.phone ?? null, appt_id: o.apptId ?? null, text: o.text, at: o.at, status: o.status });
export const rowToOutbox = (r: Row): OutboxItem => ({ id: Number(r.id), kind: r.kind as OutboxItem["kind"], channel: r.channel as OutboxItem["channel"], patient: r.patient as string, ...(r.phone ? { phone: String(r.phone) } : {}), ...(r.appt_id != null ? { apptId: Number(r.appt_id) } : {}), text: r.text as string, at: r.at as string, status: r.status as OutboxItem["status"] });

export const noteToRow = (c: string, patientId: number, n: ClinicalNote): Row => ({ clinic_id: c, id: n.id, patient_id: patientId, text: n.t, date: n.date, doctor: n.doc ?? null, appt_id: n.apptId ?? null, aporte: n.aporte ?? null, author: n.author ?? null, edited_at: n.edited ?? null });
export const fileToRow = (c: string, patientId: number, f: PatientFile): Row => ({ clinic_id: c, id: f.id, patient_id: patientId, name: f.n, size_label: f.s, date: f.date, storage_path: f.path ?? null });

/** Agrupa filas por paciente conservando el orden de entrada. */
export function groupByPatient<T>(rows: Row[], conv: (r: Row) => T): Record<number, T[]> {
  const out: Record<number, T[]> = {};
  for (const r of rows) (out[Number(r.patient_id)] ??= []).push(conv(r));
  return out;
}
export const rowToNote = (r: Row): ClinicalNote => ({ id: Number(r.id), t: r.text as string, date: r.date as string, ...(r.doctor ? { doc: r.doctor as string } : {}), ...(r.appt_id != null ? { apptId: Number(r.appt_id) } : {}), ...(r.aporte != null ? { aporte: Number(r.aporte) } : {}), ...(r.author ? { author: r.author as string } : {}), ...(r.edited_at ? { edited: r.edited_at as string } : {}) });
export const rowToFile = (r: Row): PatientFile => ({ id: Number(r.id), n: r.name as string, s: (r.size_label as string) ?? "", date: r.date as string, ...(r.storage_path ? { path: r.storage_path as string } : {}) });

// ───────── Diferencias ─────────
export interface Diff<T> { upsert: T[]; remove: (string | number)[] }

/** Elementos nuevos o cambiados, e identificadores eliminados, entre dos listas. */
export function diffById<T>(prev: T[], next: T[], id: (t: T) => string | number): Diff<T> {
  const before = new Map(prev.map((x) => [id(x), JSON.stringify(x)]));
  const seen = new Set<string | number>();
  const upsert: T[] = [];
  for (const x of next) {
    seen.add(id(x));
    if (before.get(id(x)) !== JSON.stringify(x)) upsert.push(x);
  }
  return { upsert, remove: [...before.keys()].filter((k) => !seen.has(k)) };
}

/** Aplana un mapa por paciente a una lista de {patientId, item}. */
export const flatten = <T>(m: Record<number, T[]>) => Object.entries(m).flatMap(([pid, list]) => (list ?? []).map((item) => ({ pid: Number(pid), item })));

type Idd = { id: string | number };
const hasIds = (a: unknown): a is Idd[] => Array.isArray(a) && a.every((x) => x && typeof x === "object" && ("id" in x) && (typeof (x as Idd).id === "string" || typeof (x as Idd).id === "number"));

/** Cambios del documento de módulos, listos para guardar sin pisar a otras personas: listas por elemento y el resto por sección. */
export interface ModPatches { items: { path: string[]; upsert: Idd[]; remove: (string | number)[] }[]; whole: Record<string, unknown> }
export function modPatches(prev: Record<string, unknown>, next: Record<string, unknown>): ModPatches {
  const out: ModPatches = { items: [], whole: {} };
  const list = (path: string[], a: unknown, b: unknown) => {
    const d = diffById((a ?? []) as Idd[], b as Idd[], (x) => x.id);
    if (d.upsert.length || d.remove.length) out.items.push({ path, upsert: d.upsert, remove: d.remove });
  };
  for (const k of Object.keys(next)) {
    const a = prev[k], b = next[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (hasIds(b) && (a === undefined || hasIds(a))) list([k], a, b);
    else if (k === "desc" && b && typeof b === "object") {
      for (const sub of Object.keys(b as object)) {
        const sa = (a as Record<string, unknown> | undefined)?.[sub], sb = (b as Record<string, unknown>)[sub];
        if (JSON.stringify(sa) !== JSON.stringify(sb) && hasIds(sb) && (sa === undefined || hasIds(sa))) list([k, sub], sa, sb);
      }
    } else out.whole[k] = b;
  }
  return out;
}
