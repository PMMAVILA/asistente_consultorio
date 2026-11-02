import type { ClinicalNote } from "./clinical";
import type { Payment } from "./payments";
import { limaDateOf } from "./reports";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (l: Payment[]) => round2(l.reduce((n, p) => n + p.amount, 0));

export interface HistoryRow { note: ClinicalNote; /** aporte de la sesión (S/) */ aporte: number; /** de dónde sale: anotado a mano, cobros de la sesión o ninguno */ src: "manual" | "cobros" | "ninguno" }

/**
 * Filas de la historia clínica en orden cronológico (como el cuaderno), con el aporte de cada sesión:
 * el anotado a mano; si no, lo cobrado en la cita del registro; si no, lo cobrado ese día al paciente (en el primer registro del día).
 * Los cobros anulados no cuentan. `payments` son los del paciente.
 */
export function historyRows(notes: ClinicalNote[], payments: Payment[]): HistoryRow[] {
  const sorted = [...notes].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const live = payments.filter((p) => !p.voided);
  const claimed = new Set(sorted.filter((n) => n.apptId !== undefined).map((n) => n.apptId));
  const firstOfDay = new Map<string, number>();
  for (const n of sorted) if (n.apptId === undefined && n.aporte === undefined && !firstOfDay.has(n.date)) firstOfDay.set(n.date, n.id);
  return sorted.map((n): HistoryRow => {
    if (n.aporte !== undefined) return { note: n, aporte: n.aporte, src: "manual" };
    if (n.apptId !== undefined) {
      const a = sum(live.filter((p) => p.apptId === n.apptId));
      return { note: n, aporte: a, src: a > 0 ? "cobros" : "ninguno" };
    }
    if (firstOfDay.get(n.date) === n.id) {
      const a = sum(live.filter((p) => (p.apptId === undefined || !claimed.has(p.apptId)) && limaDateOf(p.at) === n.date));
      return { note: n, aporte: a, src: a > 0 ? "cobros" : "ninguno" };
    }
    return { note: n, aporte: 0, src: "ninguno" };
  });
}

export const historyTotal = (rows: HistoryRow[]) => round2(rows.reduce((n, r) => n + r.aporte, 0));

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

/** Historia clínica lista para imprimir, con las columnas del cuaderno: fecha, procedimiento, odontólogo y aportes. */
export function historyHtml(i: { clinic: string; patient: { name: string; dni?: string }; rows: HistoryRow[]; date: (iso: string) => string; today: string }): string {
  const body = i.rows.length
    ? i.rows.map((r) => `<tr><td class="f">${esc(i.date(r.note.date))}</td><td class="p">${esc(r.note.t)}${r.note.edited ? '<div class="e">(corregido)</div>' : ""}</td><td class="o">${esc(r.note.doc ?? "")}</td><td class="a">${r.aporte > 0 ? money(r.aporte) : ""}</td></tr>`).join("")
    : '<tr><td colspan="4" style="text-align:center;color:#888;padding:24px">Sin registros todavía.</td></tr>';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Historia clínica · ${esc(i.patient.name)}</title><style>
body{font-family:Arial,sans-serif;color:#111;margin:24px;font-size:13px}
h1{font-size:18px;margin:0 0 2px}.sub{color:#555;margin-bottom:14px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #4a6fa5;padding:7px 9px;vertical-align:top;text-align:left}
th{background:#eef3fb;font-size:11px;letter-spacing:.06em;text-transform:uppercase}
td.f{white-space:nowrap;width:78px}td.p{white-space:pre-wrap;line-height:1.45}td.o{width:150px}td.a{width:84px;text-align:right;white-space:nowrap}.e{color:#888;font-size:11px;margin-top:3px}
tfoot td{font-weight:700;background:#f7f7f7}.foot{margin-top:14px;color:#888;font-size:11px}
button{margin-bottom:14px;padding:8px 16px;font-size:14px;cursor:pointer}@media print{button{display:none}body{margin:10mm}tr{page-break-inside:avoid}}
</style></head><body><button onclick="window.print()">Imprimir / guardar PDF</button>
<h1>${esc(i.clinic)} · Historia clínica</h1><div class="sub">Paciente: <b>${esc(i.patient.name)}</b>${i.patient.dni ? ` · DNI ${esc(i.patient.dni)}` : ""}</div>
<table><thead><tr><th>Fecha</th><th>Procedimiento</th><th>Odontólogo</th><th>Aportes</th></tr></thead><tbody>${body}</tbody>
<tfoot><tr><td colspan="3" style="text-align:right">Total de aportes</td><td class="a">${money(historyTotal(i.rows))}</td></tr></tfoot></table>
<div class="foot">Generado el ${esc(i.date(i.today))} · Los aportes salen de los cobros registrados en cada sesión (o del monto anotado en registros anteriores al sistema).</div></body></html>`;
}
