import { type Appt, hm } from "./agenda";
import { getSchedule } from "./brand";
import { dayWindow } from "./schedule";
import { MONTHS_SHORT, WEEKDAYS_SHORT, addDays, dayNumber, dayOfMonth, fromDayNumber, isISODate, todayISO, weekday } from "./dates";
import type { Doctor, Service } from "./media";
import type { InvItem, MatUse } from "./mod";
import { type PlanItem, type TreatmentPlan, itemBalance, planItems } from "./clinical";
import { type Expense, cashDateOf, isPayable } from "./expenses";
import { type BankMove, type SysMove, reconcile, systemMoves } from "./bank-statement";
import { type Patient, samePatientName } from "./patients";
import { PAY_METHODS, type PayMethod, type Payment } from "./payments";
import { apptCode } from "./receipts";

/** Reportes en tablas, calculados con las citas, cobros y pacientes reales de la clínica. */
export type Period = 0 | 1 | 2 | 3;
export const PERIOD_NAMES = ["Semana", "Mes", "Año", "Personalizado"] as const;
export type Range = { from: string; to: string };

export type Cell = string | number;
/** Tabla de un reporte: `money` y `pct` marcan columnas numéricas con formato (índices de columna). */
export interface Table { columns: string[]; rows: Cell[][]; total?: Cell[]; money?: number[]; pct?: number[] }
export interface Section { title: string; sub?: string; table: Table }
/** `extra`: tablas adicionales que se muestran siempre debajo del resumen (y van a su propia hoja del Excel). */
export interface Report { id: string; title: string; sub: string; summary: Table; detail: Section; extra?: Section[] }
export interface Summary { attended: number; noShowPct: number | null; income: number; total: number }

/** Periodo que termina hoy: últimos 7 días, el mes en curso, el año en curso o un rango elegido. */
export function periodRange(today: string, p: Period, custom?: Range): Range {
  if (p === 3) {
    const from = custom && isISODate(custom.from) ? custom.from : today;
    const to = custom && isISODate(custom.to) ? custom.to : today;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  if (p === 0) return { from: addDays(today, -6), to: today };
  return { from: p === 1 ? today.slice(0, 8) + "01" : today.slice(0, 5) + "01-01", to: today };
}

const inRange = (d: string, r: Range) => d >= r.from && d <= r.to;
/** Fecha (Lima) de un instante ISO. */
export const limaDateOf = (iso: string) => todayISO(new Date(iso));

/** Los identificadores nuevos son microsegundos desde 1970: de ahí sale cuándo se registró un paciente (los de ejemplo, no). */
export function createdDateOfId(id: number): string | null {
  return id > 1e15 && id < 1e16 ? todayISO(new Date(id / 1000)) : null;
}

/** Tramos de atención disponibles en el rango, según el horario configurado. */
export function capacitySlots(r: Range): number {
  const s = getSchedule();
  let n = 0;
  for (let d = dayNumber(r.from); d <= dayNumber(r.to); d++) {
    const w = dayWindow(fromDayNumber(d), s);
    if (w) n += w.to - w.from;
  }
  return n;
}

export function openDays(r: Range): number {
  let n = 0;
  for (let d = dayNumber(r.from); d <= dayNumber(r.to); d++) if (weekday(fromDayNumber(d)) !== 0) n++;
  return n;
}

/** Orden en que se listan los reportes. */
const ORDER = ["ing", "ingd", "res", "egr", "conc", "ses", "cxc", "serv", "mat", "sdia", "cli", "ocu", "nue", "can"];
const ACTIVE = new Set(["pendiente", "confirmada", "en-sala", "atendida", "reprogramada"]);
const STATUS = { pendiente: "Pendiente", confirmada: "Confirmada", "en-sala": "En sala", atendida: "Atendida", cancelada: "Cancelada", "no-show": "No-show", reprogramada: "Reprogramada", bloqueo: "Bloqueado" } as const;
const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

export function cancelReason(a: Pick<Appt, "notes">): string {
  const m = /Cancelada: ([^·]+)/.exec(a.notes ?? "");
  return m ? m[1].trim() : "Sin motivo registrado";
}

/** Cómo se agrupan los pacientes nuevos según la duración del periodo: por día, por semana o por mes. */
function buckets(r: Range): { key: (d: string) => string; labels: string[] } {
  const days = dayNumber(r.to) - dayNumber(r.from) + 1;
  if (days <= 14) {
    const list = Array.from({ length: days }, (_, i) => addDays(r.from, i));
    return { key: (d) => d, labels: list.map((d) => d) };
  }
  if (days <= 100) {
    const weeks = Math.ceil(days / 7);
    return { key: (d) => "Sem " + (Math.floor((dayNumber(d) - dayNumber(r.from)) / 7) + 1), labels: Array.from({ length: weeks }, (_, i) => "Sem " + (i + 1)) };
  }
  const months: string[] = [];
  for (let d = r.from.slice(0, 7); d <= r.to.slice(0, 7); d = nextMonth(d)) months.push(d);
  return { key: (d) => d.slice(0, 7), labels: months };
}
const nextMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
/** "2026-10-12" → "lun 12 oct" · "2026-10" → "oct 2026" · "Sem 2" queda igual. */
export function bucketLabel(l: string): string {
  if (isISODate(l)) return `${WEEKDAYS_SHORT[weekday(l)]} ${dayOfMonth(l)} ${MONTHS_SHORT[Number(l.slice(5, 7)) - 1]}`;
  return /^\d{4}-\d{2}$/.test(l) ? `${MONTHS_SHORT[Number(l.slice(5, 7)) - 1]} ${l.slice(0, 4)}` : l;
}

export function buildReports(i: { today: string; period: Period; custom?: Range; appts: Appt[]; payments: Payment[]; patients: Patient[]; doctors: Doctor[]; /** catálogo, para mostrar el código de cada tratamiento */ services?: Service[]; /** liquidaciones de materiales de las atenciones */ mats?: MatUse[]; /** inventario actual (stock) */ inv?: InvItem[]; /** planes de tratamiento (para cuentas por cobrar) */ plans?: Record<number, TreatmentPlan>; /** egresos (registro de compras) */ expenses?: Expense[]; /** estado de cuenta del banco cargado y los medios de pago que van a esa cuenta */ bank?: { moves: BankMove[]; methods: readonly PayMethod[]; file?: string } }): { reports: Report[]; summary: Summary; range: Range } {
  const range = periodRange(i.today, i.period, i.custom);
  // Los bloqueos de horario (almuerzo, reuniones) no son citas: no entran a ningún reporte.
  const appts = i.appts.filter((a) => a.st !== "bloqueo" && inRange(a.date, range));
  const pays = i.payments.filter((p) => !p.voided && inRange(limaDateOf(p.at), range));
  const docName = (id: number) => i.doctors.find((d) => d.id === id)?.full ?? "Doctor sin asignar";
  const apptRow = (a: Appt): Cell[] => [a.date, hm(a.slot), a.p, a.s, docName(a.doc), STATUS[a.st], a.dur * 15];

  // Ocupación por doctor
  const capacity = capacitySlots(range);
  const ocuRows = i.doctors.map((d): Cell[] => {
    const mine = appts.filter((a) => a.doc === d.id && ACTIVE.has(a.st));
    const used = mine.reduce((n, a) => n + a.dur, 0);
    return [d.full, mine.length, used, capacity, capacity ? Math.min(100, pct(used, capacity)) : 0];
  });

  // Ingresos por servicio
  const byService = new Map<string, { n: number; sum: number }>();
  for (const p of pays) {
    const k = p.concept || "Sin concepto";
    const cur = byService.get(k) ?? { n: 0, sum: 0 };
    byService.set(k, { n: cur.n + 1, sum: cur.sum + p.amount });
  }
  const income = round2(pays.reduce((n, p) => n + p.amount, 0));
  const codeOf = (concept: string) => i.services?.find((s) => s.name === concept)?.code ?? "—";
  const ingRows = [...byService.entries()].sort((a, b) => b[1].sum - a[1].sum).map(([k, v]): Cell[] => [k, codeOf(k), v.n, round2(v.sum), pct(v.sum, income)]);

  // Pacientes nuevos
  const b = buckets(range);
  const fresh = new Map(b.labels.map((l) => [l, 0]));
  const newPatients: Cell[][] = [];
  for (const p of i.patients) {
    const c = createdDateOfId(p.id);
    if (c && inRange(c, range)) {
      fresh.set(b.key(c), (fresh.get(b.key(c)) ?? 0) + 1);
      newPatients.push([c, p.name, p.dni, p.phone, p.email ?? "", p.web ? "Reserva web" : "Registrado en la clínica"]);
    }
  }
  newPatients.sort((x, y) => String(x[0]).localeCompare(String(y[0])));

  // Cancelaciones
  const cancelled = appts.filter((a) => a.st === "cancelada");
  const reasons = new Map<string, number>();
  for (const a of cancelled) reasons.set(cancelReason(a), (reasons.get(cancelReason(a)) ?? 0) + 1);

  const attended = appts.filter((a) => a.st === "atendida").length;
  const noShow = appts.filter((a) => a.st === "no-show").length;
  const sumCol = (rows: Cell[][], c: number) => rows.reduce((n, r) => n + Number(r[c]), 0);

  // ── Reportes detallados ──
  const horaDe = (iso: string) => {
    const m = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
    return m;
  };
  // Uso de materiales: lo liquidado en las atenciones del periodo (por fecha de liquidación, hora de Lima).
  const uses = (i.mats ?? []).filter((m) => inRange(limaDateOf(m.at), range)).sort((x, y) => x.at.localeCompare(y.at));
  const matAgg = new Map<string, { n: string; u: string; qty: number; cost: number; appts: Set<number> }>();
  for (const m of uses) for (const l of m.lines) {
    const cur = matAgg.get(l.invId) ?? { n: l.n, u: l.u, qty: 0, cost: 0, appts: new Set<number>() };
    cur.qty = round2(cur.qty + l.qty);
    cur.cost = round2(cur.cost + l.qty * (l.cost ?? 0));
    cur.appts.add(m.apptId);
    matAgg.set(l.invId, cur);
  }
  const matRows = [...matAgg.entries()].sort((a, b) => a[1].n.localeCompare(b[1].n)).map(([id, v]): Cell[] => {
    const stock = i.inv?.find((x) => x.id === id);
    return [v.n, v.u, v.appts.size, v.qty, stock ? stock.qty : "—", v.cost];
  });
  const matDetail = uses.flatMap((m) => m.lines.map((l): Cell[] => {
    const a = i.appts.find((x) => x.id === m.apptId);
    return [limaDateOf(m.at), horaDe(m.at), apptCode(m.apptId), m.patient, a ? docName(a.doc) : "—", m.service, l.n, l.qty, l.u, round2(l.qty * (l.cost ?? 0))];
  }));

  // Servicios por día: una fila por día y servicio
  const sd = new Map<string, { date: string; svc: string; n: number; att: number; canc: number; sum: number }>();
  const sdRow = (date: string, svc: string) => {
    const k = date + "|" + svc;
    if (!sd.has(k)) sd.set(k, { date, svc, n: 0, att: 0, canc: 0, sum: 0 });
    return sd.get(k)!;
  };
  for (const a of appts) {
    const r = sdRow(a.date, a.s);
    if (a.st === "cancelada") r.canc++;
    else r.n++;
    if (a.st === "atendida") r.att++;
  }
  for (const p of pays) sdRow(limaDateOf(p.at), p.concept || "Sin concepto").sum += p.amount;
  const sdRows = [...sd.values()].sort((x, y) => x.date.localeCompare(y.date) || x.svc.localeCompare(y.svc));

  // Servicios del periodo (sirve también para un rango personalizado)
  const sv = new Map<string, { n: number; att: number; canc: number; ns: number; pays: number; sum: number }>();
  const svRow = (svc: string) => {
    if (!sv.has(svc)) sv.set(svc, { n: 0, att: 0, canc: 0, ns: 0, pays: 0, sum: 0 });
    return sv.get(svc)!;
  };
  for (const a of appts) {
    const r = svRow(a.s);
    if (a.st === "cancelada") r.canc++;
    else r.n++;
    if (a.st === "atendida") r.att++;
    if (a.st === "no-show") r.ns++;
  }
  for (const p of pays) { const r = svRow(p.concept || "Sin concepto"); r.pays++; r.sum += p.amount; }
  const svRows = [...sv.entries()].sort((x, y) => y[1].sum - x[1].sum || y[1].n - x[1].n).map(([k, v]): Cell[] => [k, v.n, v.att, v.canc, v.ns, v.pays, round2(v.sum), v.pays ? round2(v.sum / v.pays) : 0]);

  // Ingresos detallados: por día y método de pago
  const methodCols = [...PAY_METHODS];
  const byDay = new Map<string, { n: number; m: Record<string, number> }>();
  for (const p of pays) {
    const d = limaDateOf(p.at);
    const r = byDay.get(d) ?? { n: 0, m: {} };
    r.n++;
    r.m[p.method] = (r.m[p.method] ?? 0) + p.amount;
    byDay.set(d, r);
  }
  const idRows = [...byDay.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([d, r]): Cell[] => [d, r.n, ...methodCols.map((m) => round2(r.m[m] ?? 0)), round2(Object.values(r.m).reduce((n, v) => n + v, 0))]);
  const idTotal: Cell[] = ["Total", pays.length, ...methodCols.map((m) => round2(pays.filter((p) => p.method === m).reduce((n, p) => n + p.amount, 0))), income];
  const apptOf = (id?: number) => i.appts.find((a) => a.id === id);

  // Pagos por sesión: una fila por cita (o por comprobante, si el pago no fue de una cita)
  const groups = new Map<string, Payment[]>();
  for (const p of pays) groups.set(p.apptId ? `a${p.apptId}` : `n${p.no}`, [...(groups.get(p.apptId ? `a${p.apptId}` : `n${p.no}`) ?? []), p]);
  // Un comprobante por cita: sus tratamientos se agrupan en una sola fila.
  const byNo = new Map<string, typeof pays>();
  for (const p of pays.slice().sort((x, y) => x.at.localeCompare(y.at))) byNo.set(p.no, [...(byNo.get(p.no) ?? []), p]);
  const receiptRows: Cell[][] = [...byNo.values()].map((l): Cell[] => {
    const f = l[0];
    return [limaDateOf(f.at), horaDe(f.at), f.apptId ? apptCode(f.apptId) : "—", f.no, f.patient, [...new Set(l.map((x) => x.concept))].join(" + "), [...new Set(l.map((x) => codeOf(x.concept)))].filter((c) => c !== "—").join(" + ") || "—", apptOf(f.apptId) ? docName(apptOf(f.apptId)!.doc) : "—", [...new Set(l.map((x) => x.method))].join(" + "), round2(l.reduce((n, x) => n + x.amount, 0))];
  });
  const sesRows: Cell[][] = [...groups.values()].map((list): Cell[] => {
    const first = list[0], ap = apptOf(first.apptId);
    const uniq = (xs: string[]) => [...new Set(xs)].join(" + ");
    return [first.apptId ? apptCode(first.apptId) : "—", ap ? ap.date : limaDateOf(first.at), ap ? hm(ap.slot) : horaDe(first.at), ap?.p ?? first.patient, ap ? docName(ap.doc) : "—", uniq(list.map((p) => p.concept)), uniq(list.map((p) => p.no)), uniq(list.map((p) => p.method)), round2(list.reduce((n, p) => n + p.amount, 0))];
  }).sort((x, y) => String(x[1]).localeCompare(String(y[1])) || String(x[2]).localeCompare(String(y[2])));

  // Clientes detallado: pacientes con movimiento en el periodo (citas, cobros o registro)
  const todayISO0 = i.today;
  const cliRows: Cell[][] = [];
  const claimed = new Set<number>();
  for (const p of i.patients) {
    const mine = appts.filter((a) => (a.dni && p.dni && a.dni === p.dni) || samePatientName(a.p, p.name));
    const myPays = pays.filter((x) => samePatientName(x.patient, p.name));
    const created = createdDateOfId(p.id);
    const isNew = !!created && inRange(created, range);
    if (!mine.length && !myPays.length && !isNew) continue;
    mine.forEach((a) => claimed.add(a.id));
    const all = i.appts.filter((a) => a.st !== "cancelada" && ((a.dni && p.dni && a.dni === p.dni) || samePatientName(a.p, p.name)));
    const last = all.filter((a) => a.date <= todayISO0).sort((x, y) => y.date.localeCompare(x.date))[0];
    const next = all.filter((a) => a.date > todayISO0).sort((x, y) => x.date.localeCompare(y.date))[0];
    cliRows.push([p.name, p.dni, p.phone, p.email ?? "", p.web ? "Reserva web" : "Clínica", created ?? "—",
      mine.filter((a) => a.st !== "cancelada").length, mine.filter((a) => a.st === "atendida").length, mine.filter((a) => a.st === "cancelada").length, mine.filter((a) => a.st === "no-show").length,
      last?.date ?? "—", next?.date ?? "—", round2(myPays.reduce((n, x) => n + x.amount, 0)), p.alerts.join("; ")]);
  }
  // Citas de nombres sin ficha de paciente
  const orphan = new Map<string, Appt[]>();
  for (const a of appts) if (!claimed.has(a.id)) orphan.set(a.p, [...(orphan.get(a.p) ?? []), a]);
  for (const [name, list] of orphan) {
    cliRows.push([name, list[0].dni ?? "", list[0].phone ?? "", "", "Sin ficha", "—", list.filter((a) => a.st !== "cancelada").length, list.filter((a) => a.st === "atendida").length, list.filter((a) => a.st === "cancelada").length, list.filter((a) => a.st === "no-show").length, "—", "—", 0, ""]);
  }
  cliRows.sort((x, y) => String(x[0]).localeCompare(String(y[0])));

  return {
    range,
    summary: { attended, noShowPct: attended + noShow ? Math.round((noShow / (attended + noShow)) * 100) : null, income, total: appts.filter((a) => a.st !== "cancelada").length },
    reports: [
      {
        id: "ocu", title: "Ocupación por doctor", sub: "Tramos de 15 min agendados sobre la capacidad según el horario de atención",
        summary: { columns: ["Doctor", "Citas", "Tramos agendados", "Capacidad (tramos)", "Ocupación %"], rows: ocuRows, pct: [4] },
        detail: { title: "Citas del periodo", table: { columns: ["Fecha", "Hora", "Paciente", "Servicio", "Doctor", "Estado", "Duración (min)"], rows: appts.slice().sort((x, y) => x.date.localeCompare(y.date) || x.slot - y.slot).map(apptRow) } },
      },
      {
        id: "ing", title: "Ingresos por servicio", sub: "Soles cobrados en el periodo",
        summary: { columns: ["Servicio", "Código", "Cobros", "Monto (S/)", "% del total"], rows: ingRows, total: ["Total", "", pays.length, income, ingRows.length ? 100 : 0], money: [3], pct: [4] },
        detail: { title: "Cobros del periodo", table: { columns: ["Fecha", "Código de cita", "Comprobante", "Paciente", "Servicio", "Código", "Método", "Monto (S/)"], rows: pays.slice().sort((x, y) => x.at.localeCompare(y.at)).map((p): Cell[] => [limaDateOf(p.at), p.apptId ? apptCode(p.apptId) : "—", p.no, p.patient, p.concept, codeOf(p.concept), p.method, p.amount]), total: ["Total", "", "", "", "", "", "", income], money: [7] } },
      },
      {
        id: "nue", title: "Pacientes nuevos", sub: "Pacientes registrados en el periodo (los creados antes de usar el sistema no tienen fecha)",
        summary: { columns: ["Periodo", "Pacientes nuevos"], rows: [...fresh.entries()].map(([l, n]): Cell[] => [bucketLabel(l), n]), total: ["Total", newPatients.length] },
        detail: { title: "Pacientes registrados", table: { columns: ["Fecha de registro", "Paciente", "DNI", "Celular", "Correo", "Origen"], rows: newPatients } },
      },
      {
        id: "can", title: "Cancelaciones y motivos", sub: "Citas canceladas por motivo",
        summary: { columns: ["Motivo", "Cantidad", "% del total"], rows: [...reasons.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]): Cell[] => [k, n, pct(n, cancelled.length)]), total: ["Total", cancelled.length, cancelled.length ? 100 : 0], pct: [2] },
        detail: { title: "Citas canceladas", table: { columns: ["Fecha", "Hora", "Paciente", "Servicio", "Doctor", "Motivo"], rows: cancelled.slice().sort((x, y) => x.date.localeCompare(y.date) || x.slot - y.slot).map((a): Cell[] => [a.date, hm(a.slot), a.p, a.s, docName(a.doc), cancelReason(a)]) } },
      },
      {
        id: "ingd", title: "Ingresos detallados", sub: "Cobros por día y método de pago, con el detalle de cada comprobante",
        summary: { columns: ["Fecha", "Cobros", ...methodCols.map((m) => m + " (S/)"), "Total (S/)"], rows: idRows, total: idTotal, money: [...methodCols.map((_, k) => k + 2), methodCols.length + 2] },
        detail: { title: "Comprobantes (uno por cita o sesión)", table: { columns: ["Fecha", "Hora", "Código de cita", "Comprobante", "Paciente", "Tratamientos", "Códigos", "Doctor", "Método", "Monto (S/)"], rows: receiptRows, total: ["Total", "", "", "", "", "", "", "", "", income], money: [9] } },
      },
      {
        id: "mat", title: "Uso de materiales", sub: "Materiales liquidados en las atenciones del periodo, por producto, y su stock actual",
        summary: { columns: ["Material", "Unidad", "Atenciones", "Cantidad usada", "Stock actual", "Costo (S/)"], rows: matRows, total: ["Total", "", new Set(uses.map((m) => m.apptId)).size, "", "", round2(matRows.reduce((n, r) => n + Number(r[5]), 0))], money: [5] },
        detail: { title: "Liquidaciones de materiales", table: { columns: ["Fecha", "Hora", "Código de cita", "Paciente", "Doctor", "Tratamiento", "Material", "Cantidad", "Unidad", "Costo (S/)"], rows: matDetail, money: [9] } },
      },
      {
        id: "ses", title: "Pagos por sesión", sub: "Cobros agrupados por cita (código CIT-…): tratamientos, comprobantes, métodos y total de cada sesión",
        summary: { columns: ["Código de cita", "Fecha", "Hora", "Paciente", "Doctor", "Tratamientos cobrados", "Comprobantes", "Métodos", "Monto (S/)"], rows: sesRows, total: ["Total", "", "", "", "", "", "", "", income], money: [8] },
        detail: { title: "Cobros de cada sesión", table: { columns: ["Código de cita", "Fecha", "Hora", "Comprobante", "Paciente", "Tratamiento", "Código", "Método", "Monto (S/)"], rows: pays.slice().sort((x, y) => (x.apptId ?? 0) - (y.apptId ?? 0) || x.at.localeCompare(y.at)).map((p): Cell[] => [p.apptId ? apptCode(p.apptId) : "—", limaDateOf(p.at), horaDe(p.at), p.no, p.patient, p.concept, codeOf(p.concept), p.method, p.amount]), total: ["Total", "", "", "", "", "", "", "", income], money: [8] } },
      },
      receivablesReport({ today: i.today, patients: i.patients, plans: i.plans ?? {}, payments: i.payments, services: i.services }),
      ...expenseReports({ range, pays, expenses: i.expenses ?? [] }),
      conciliationReport({ today: i.today, range, payments: i.payments, expenses: i.expenses ?? [], patients: i.patients, plans: i.plans ?? {}, appts: i.appts, services: i.services, bank: i.bank }),
      {
        id: "serv", title: "Servicios", sub: "Citas, atención y cobros por servicio en el periodo (elige un rango personalizado para comparar fechas)",
        summary: { columns: ["Servicio", "Citas agendadas", "Atendidas", "Canceladas", "No-show", "Cobros", "Cobrado (S/)", "Ticket promedio (S/)"], rows: svRows, total: ["Total", sumCol(svRows, 1), sumCol(svRows, 2), sumCol(svRows, 3), sumCol(svRows, 4), sumCol(svRows, 5), round2(sumCol(svRows, 6)), pays.length ? round2(income / pays.length) : 0], money: [6, 7] },
        detail: { title: "Citas por servicio", table: { columns: ["Servicio", "Fecha", "Hora", "Paciente", "Doctor", "Estado", "Duración (min)"], rows: appts.slice().sort((x, y) => x.s.localeCompare(y.s) || x.date.localeCompare(y.date) || x.slot - y.slot).map((a): Cell[] => [a.s, a.date, hm(a.slot), a.p, docName(a.doc), STATUS[a.st], a.dur * 15]) } },
      },
      {
        id: "sdia", title: "Servicios por día", sub: "Cuántos servicios se agendaron, atendieron, cancelaron y cobraron cada día",
        summary: { columns: ["Fecha", "Servicio", "Citas agendadas", "Atendidas", "Canceladas", "Cobrado (S/)"], rows: sdRows.map((r): Cell[] => [r.date, r.svc, r.n, r.att, r.canc, round2(r.sum)]), total: ["Total", "", sdRows.reduce((n, r) => n + r.n, 0), sdRows.reduce((n, r) => n + r.att, 0), sdRows.reduce((n, r) => n + r.canc, 0), round2(sdRows.reduce((n, r) => n + r.sum, 0))], money: [5] },
        detail: { title: "Citas del periodo", table: { columns: ["Fecha", "Hora", "Paciente", "Servicio", "Doctor", "Estado", "Duración (min)"], rows: appts.slice().sort((x, y) => x.date.localeCompare(y.date) || x.slot - y.slot).map(apptRow) } },
      },
      {
        id: "cli", title: "Clientes detallado", sub: "Pacientes con citas, cobros o registro en el periodo, con su historial de asistencia y lo pagado",
        summary: { columns: ["Paciente", "DNI", "Celular", "Correo", "Origen", "Registro", "Citas", "Atendidas", "Canceladas", "No-show", "Última cita", "Próxima cita", "Pagado (S/)", "Alertas médicas"], rows: cliRows, total: ["Total", "", "", "", "", "", sumCol(cliRows, 6), sumCol(cliRows, 7), sumCol(cliRows, 8), sumCol(cliRows, 9), "", "", round2(sumCol(cliRows, 12)), ""], money: [12] },
        detail: { title: "Pacientes registrados en el periodo", table: { columns: ["Fecha de registro", "Paciente", "DNI", "Celular", "Correo", "Origen"], rows: newPatients } },
      },
    ].map((r) => (r.id === "ocu" ? { ...r, summary: { ...r.summary, total: ["Total", sumCol(ocuRows, 1), sumCol(ocuRows, 2), "", ""] } } : r))
      .sort((x, y) => ORDER.indexOf(x.id) - ORDER.indexOf(y.id)),
  };
}

/** Egresos por categoría y resultado (ingresos − egresos) del periodo. Los egresos cuentan por la fecha de la compra; los anulados no cuentan. */
export function expenseReports(i: { range: Range; pays: Payment[]; expenses: Expense[] }): Report[] {
  const live = i.expenses.filter((e) => !e.voided && inRange(e.date, i.range));
  const total = round2(live.reduce((n, e) => n + e.amount, 0));
  const income = round2(i.pays.reduce((n, p) => n + p.amount, 0));
  const byCat = new Map<string, { n: number; sum: number }>();
  for (const e of live) { const cur = byCat.get(e.category) ?? { n: 0, sum: 0 }; byCat.set(e.category, { n: cur.n + 1, sum: cur.sum + e.amount }); }
  const catRows = [...byCat.entries()].sort((a, b) => b[1].sum - a[1].sum).map(([k, v]): Cell[] => [k, v.n, round2(v.sum), pct(v.sum, total)]);
  const detailRows = live.slice().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .map((e): Cell[] => [e.date, e.kind === "suministro" ? "Suministro" : "Servicio o tercero", e.supplier, e.ruc ?? "", `${e.docType}${e.docNo ? ` ${e.docNo}` : ""}`, e.concept, e.category, e.method, e.by ?? "", e.amount]);
  const b = buckets(i.range);
  const inc = new Map(b.labels.map((l) => [l, 0])), exp = new Map(b.labels.map((l) => [l, 0]));
  for (const p of i.pays) { const k = b.key(limaDateOf(p.at)); if (inc.has(k)) inc.set(k, (inc.get(k) ?? 0) + p.amount); }
  // Resultado de caja: cada egreso cuenta el día en que salió el dinero (las compras al crédito, cuando se pagaron; las por pagar, no).
  const paid = i.expenses.filter((e) => !e.voided && cashDateOf(e) && inRange(cashDateOf(e)!, i.range));
  const paidTotal = round2(paid.reduce((n, e) => n + e.amount, 0));
  for (const e of paid) { const k = b.key(cashDateOf(e)!); if (exp.has(k)) exp.set(k, (exp.get(k) ?? 0) + e.amount); }
  const resRows = b.labels.map((l): Cell[] => [bucketLabel(l), round2(inc.get(l) ?? 0), round2(exp.get(l) ?? 0), round2((inc.get(l) ?? 0) - (exp.get(l) ?? 0))]);
  const detail = { title: "Compras del periodo", table: { columns: ["Fecha", "Tipo", "Proveedor", "RUC", "Comprobante", "Concepto", "Categoría", "Método", "Registró", "Monto (S/)"], rows: detailRows, total: ["Total", "", "", "", "", "", "", "", "", total] as Cell[], money: [9] } };
  return [
    {
      id: "egr", title: "Egresos por categoría", sub: "Soles gastados en el periodo (compras de suministros y servicios), por categoría",
      summary: { columns: ["Categoría", "Compras", "Monto (S/)", "% del total"], rows: catRows, total: ["Total", live.length, total, catRows.length ? 100 : 0], money: [2], pct: [3] }, detail,
    },
    {
      id: "res", title: "Ingresos vs egresos", sub: "Lo cobrado menos lo pagado en el periodo (resultado de caja, sin impuestos; las compras al crédito cuentan cuando se pagan)",
      summary: { columns: ["Periodo", "Ingresos (S/)", "Egresos (S/)", "Resultado (S/)"], rows: resRows, total: ["Total", income, paidTotal, round2(income - paidTotal)], money: [1, 2, 3] }, detail,
    },
  ];
}

const AGING = ["0–30 días", "31–60 días", "61–90 días", "Más de 90 días"] as const;
const agingIdx = (d: number) => (d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3);

export interface ReceivableLine { pid: number; name: string; dni: string; phone: string; item: PlanItem; saldo: number; last: string; ref: string; days: number }

/** Tratamientos con saldo pendiente, del más antiguo al más reciente. Es la fuente única de «por cobrar» (reporte, Finanzas e Inicio). */
export function receivableLines(i: { today: string; patients: Patient[]; plans: Record<number, TreatmentPlan>; payments: Payment[] }): ReceivableLine[] {
  const lastPay = new Map<string, string>();
  for (const p of i.payments) {
    if (p.voided || !p.itemId || p.patientId === undefined) continue;
    const k = `${p.patientId}:${p.itemId}`, d = limaDateOf(p.at);
    if (d > (lastPay.get(k) ?? "")) lastPay.set(k, d);
  }
  const days = (ref: string) => (isISODate(ref) ? Math.max(0, dayNumber(i.today) - dayNumber(ref)) : 0);
  const lines: ReceivableLine[] = [];
  for (const [id, plan] of Object.entries(i.plans)) {
    const pid = Number(id), pat = i.patients.find((p) => p.id === pid);
    for (const it of planItems(plan)) {
      const saldo = round2(itemBalance(it));
      if (saldo <= 0.005) continue;
      const last = lastPay.get(`${pid}:${it.id}`) ?? "";
      const ref = last || it.at || "";
      lines.push({ pid, name: pat?.name ?? `Paciente ${pid}`, dni: pat?.dni ?? "", phone: pat?.phone ?? "", item: it, saldo, last, ref, days: days(ref) });
    }
  }
  return lines.sort((a, b) => b.days - a.days || b.saldo - a.saldo || a.name.localeCompare(b.name, "es"));
}

/**
 * Cuentas por cobrar: lo que cada paciente aún debe de sus tratamientos (precio − pagado), a la fecha de hoy (no depende del periodo).
 * La antigüedad cuenta los días desde el último pago de ese tratamiento (o desde su alta, si nunca se pagó). Los pagos anulados no cuentan.
 */
export function receivablesReport(i: { today: string; patients: Patient[]; plans: Record<number, TreatmentPlan>; payments: Payment[]; services?: Service[] }): Report {
  const lines = receivableLines(i);
  const codeOf = (name: string) => i.services?.find((s) => s.name === name.replace(/\s×\d+$/, ""))?.code ?? "—";

  const byPatient = new Map<number, { name: string; dni: string; phone: string; n: number; saldo: number; aging: number[] }>();
  for (const l of lines) {
    const cur = byPatient.get(l.pid) ?? { name: l.name, dni: l.dni, phone: l.phone, n: 0, saldo: 0, aging: [0, 0, 0, 0] };
    cur.n++; cur.saldo += l.saldo; cur.aging[agingIdx(l.days)] += l.saldo;
    byPatient.set(l.pid, cur);
  }
  const sumRows = [...byPatient.values()].sort((a, b) => b.saldo - a.saldo || a.name.localeCompare(b.name, "es"))
    .map((p): Cell[] => [p.name, p.dni, p.phone, p.n, round2(p.saldo), ...p.aging.map(round2)]);
  const total = round2(lines.reduce((n, l) => n + l.saldo, 0));
  const aging = AGING.map((_, k) => round2(lines.filter((l) => agingIdx(l.days) === k).reduce((n, l) => n + l.saldo, 0)));
  const price = round2(lines.reduce((n, l) => n + l.item.price, 0)), paid = round2(lines.reduce((n, l) => n + (l.item.paid ?? 0), 0));
  return {
    id: "cxc", title: "Detalles de cuentas por cobrar", sub: "Saldos pendientes de los tratamientos de cada paciente, a hoy, con su antigüedad (no depende del periodo elegido)",
    summary: { columns: ["Paciente", "DNI", "Celular", "Tratamientos con saldo", "Saldo total (S/)", ...AGING.map((a) => `${a} (S/)`)], rows: sumRows, total: ["Total", "", "", lines.length, total, ...aging], money: [4, 5, 6, 7, 8] },
    detail: {
      title: "Tratamientos con saldo pendiente",
      table: {
        columns: ["Paciente", "DNI", "Celular", "Tratamiento", "Código", "Alta", "Último pago", "Antigüedad (días)", "Sesiones (hechas / previstas)", "Precio (S/)", "Pagado (S/)", "Saldo (S/)"],
        rows: lines.map((l): Cell[] => [l.name, l.dni, l.phone, l.item.name, codeOf(l.item.name), l.item.at ?? "—", l.last || "—", l.days, `${l.item.done} / ${l.item.total}`, l.item.price, round2(l.item.paid ?? 0), l.saldo]),
        total: ["Total", "", "", "", "", "", "", "", "", price, paid, total], money: [9, 10, 11],
      },
    },
  };
}

/** Medios de pago que, por defecto, entran o salen de la cuenta del banco (el efectivo va a caja). */
export const BANK_METHODS: readonly PayMethod[] = PAY_METHODS.filter((m) => m !== "Efectivo");

/**
 * Conciliación bancaria: cruza el estado de cuenta del banco con los cobros y los pagos a proveedores registrados en el periodo,
 * y suma la posición a hoy de las cuentas por cobrar (pacientes) y por pagar (proveedores). El detalle son los pagos de cada cliente,
 * con su comprobante, su cita y el medio de pago.
 */
export function conciliationReport(i: { today: string; range: Range; payments: Payment[]; expenses: Expense[]; patients: Patient[]; plans: Record<number, TreatmentPlan>; appts: Appt[]; services?: Service[]; bank?: { moves: BankMove[]; methods: readonly PayMethod[]; file?: string } }): Report {
  const pays = i.payments.filter((p) => !p.voided && inRange(limaDateOf(p.at), i.range));
  const live = i.expenses.filter((e) => !e.voided);
  const apptOf = (id?: number) => (id ? i.appts.find((a) => a.id === id) : undefined);
  const sum = (xs: number[]) => round2(xs.reduce((n, v) => n + v, 0));
  const hora = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

  // Movimientos del sistema por medio de pago (cobros por fecha de cobro; pagos a proveedores por fecha de pago).
  const outs = live.filter((e) => cashDateOf(e) && inRange(cashDateOf(e)!, i.range));
  const methods = i.bank?.methods ?? BANK_METHODS;
  const byMethod = PAY_METHODS.map((m): Cell[] => {
    const ins = pays.filter((p) => p.method === m), os = outs.filter((e) => e.method === m);
    const a = sum(ins.map((p) => p.amount)), b = sum(os.map((e) => e.amount));
    return [m, methods.includes(m) ? "Cuenta del banco" : "Caja", ins.length, a, os.length, b, round2(a - b)];
  });
  const methodTable: Table = { columns: ["Medio de pago", "Va a", "Cobros", "Ingresos (S/)", "Pagos a proveedores", "Egresos (S/)", "Neto (S/)"], rows: byMethod,
    total: ["Total", "", sum(byMethod.map((r) => Number(r[2]))), sum(byMethod.map((r) => Number(r[3]))), sum(byMethod.map((r) => Number(r[4]))), sum(byMethod.map((r) => Number(r[5]))), sum(byMethod.map((r) => Number(r[6])))], money: [3, 5, 6] };

  // Cuentas por cobrar y por pagar, a hoy.
  const cxc = receivablesReport({ today: i.today, patients: i.patients, plans: i.plans, payments: i.payments, services: i.services });
  const cxcTotal = Number(cxc.summary.total?.[4] ?? 0), cxcN = Number(cxc.summary.total?.[3] ?? 0);
  const due = live.filter(isPayable).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || a.id - b.id);
  const late = (e: Expense) => Math.max(0, dayNumber(i.today) - dayNumber(e.due!));
  const cxpTotal = sum(due.map((e) => e.amount));
  const cxpTable: Table = {
    columns: ["Proveedor", "RUC", "Comprobante", "Concepto", "Fecha de compra", "Vence", "Días vencido", "Medio previsto", "Monto (S/)"],
    rows: due.map((e): Cell[] => [e.supplier, e.ruc ?? "", `${e.docType}${e.docNo ? ` ${e.docNo}` : ""}`, e.concept, e.date, e.due!, late(e), e.method, e.amount]),
    total: ["Total", "", "", "", "", "", "", "", cxpTotal], money: [8],
  };

  // Pagos por cliente: cada cobro con su comprobante, su cita y el medio de pago.
  const dniOf = (p: Payment) => (p.patientId !== undefined ? i.patients.find((x) => x.id === p.patientId) : i.patients.find((x) => samePatientName(x.name, p.patient)))?.dni ?? "";
  const nameOf = (p: Payment) => (p.patientId !== undefined ? i.patients.find((x) => x.id === p.patientId)?.name : undefined) ?? p.patient;
  const clientRows = pays.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b), "es") || a.at.localeCompare(b.at)).map((p): Cell[] => {
    const a = apptOf(p.apptId);
    return [nameOf(p), dniOf(p), limaDateOf(p.at), hora(p.at), p.no, p.apptId ? apptCode(p.apptId) : "—", a ? `${a.date} ${hm(a.slot)}` : "—", p.concept, p.method, methods.includes(p.method) ? "Banco" : "Caja", p.amount];
  });
  const detail: Section = { title: "Pagos por cliente (comprobante, cita y medio de pago)", table: { columns: ["Paciente", "DNI", "Fecha de pago", "Hora", "Comprobante", "Código de cita", "Fecha de la cita", "Tratamiento", "Medio de pago", "Va a", "Monto (S/)"], rows: clientRows, total: ["Total", "", "", "", "", "", "", "", "", "", sum(pays.map((p) => p.amount))], money: [10] } };

  const position: Section = { title: "Posición a hoy: cuentas por cobrar y por pagar", table: { columns: ["Concepto", "Documentos", "Monto (S/)"], rows: [["Por cobrar a pacientes (saldos de tratamientos)", cxcN, cxcTotal], ["Por pagar a proveedores (compras al crédito)", due.length, cxpTotal]], total: ["Neto (por cobrar − por pagar)", "", round2(cxcTotal - cxpTotal)], money: [2] } };
  const rest: Section[] = [
    position,
    { title: "Cuentas por cobrar (a hoy)", sub: "Saldos de los tratamientos de cada paciente, con su antigüedad", table: cxc.summary },
    { title: "Cuentas por pagar (a hoy)", sub: "Compras al crédito aún no pagadas al proveedor, de la que vence primero a la última", table: cxpTable },
  ];

  if (!i.bank?.moves.length) {
    return {
      id: "conc", title: "Conciliación bancaria", sub: "Carga el estado de cuenta del banco (Excel o CSV) para cruzarlo con los cobros y pagos del sistema. Mientras tanto: movimientos del sistema por medio de pago",
      summary: methodTable, detail, extra: rest,
    };
  }

  const bankIn = i.bank.moves.filter((m) => inRange(m.date, i.range));
  const outside = i.bank.moves.length - bankIn.length;
  const sys = systemMoves({ range: i.range, payments: i.payments, expenses: i.expenses, methods, limaDate: limaDateOf });
  const r = reconcile(bankIn, sys);
  const abs = (xs: number[]) => sum(xs);
  const credits = bankIn.filter((m) => m.amount > 0), debits = bankIn.filter((m) => m.amount < 0);
  const mIn = r.matched.filter((m) => m.bank.amount > 0), mOut = r.matched.filter((m) => m.bank.amount < 0);
  const sysIn = sys.filter((s) => s.amount > 0), sysOut = sys.filter((s) => s.amount < 0);
  const ok = r.bankOnly.length === 0 && r.sysOnly.length === 0;
  const summary: Table = {
    columns: ["Concepto", "Movimientos", "Monto (S/)"],
    rows: [
      ["Abonos en el estado de cuenta", credits.length, abs(credits.map((m) => m.amount))],
      ["Cobros registrados (medios que van al banco)", sysIn.length, abs(sysIn.map((s) => s.amount))],
      ["Abonos conciliados con cobros", mIn.length, abs(mIn.map((m) => m.bank.amount))],
      ["Cargos en el estado de cuenta", debits.length, abs(debits.map((m) => m.amount))],
      ["Pagos a proveedores registrados (medios que van al banco)", sysOut.length, abs(sysOut.map((s) => s.amount))],
      ["Cargos conciliados con pagos a proveedores", mOut.length, abs(mOut.map((m) => m.bank.amount))],
      ["En el banco, sin registrar en el sistema", r.bankOnly.length, abs(r.bankOnly.map((m) => m.amount))],
      ["En el sistema, sin ver en el banco", r.sysOnly.length, abs(r.sysOnly.map((s) => s.amount))],
    ],
    total: ["Diferencia neta (banco − sistema)", "", round2(abs(bankIn.map((m) => m.amount)) - abs(sys.map((s) => s.amount)))], money: [2],
  };
  const sysDoc = (s: SysMove) => s.doc;
  const extra: Section[] = [
    { title: `Conciliados (${r.matched.length})`, sub: "Cada movimiento del banco con el cobro o pago del sistema que le corresponde (mismo monto, hasta 3 días de diferencia; un abono puede juntar varios cobros del mismo día y medio)",
      table: { columns: ["Fecha banco", "Nº de operación", "Descripción del banco", "Monto banco (S/)", "Fecha sistema", "Tipo", "Documento", "Paciente o proveedor", "Código de cita", "Medio", "Días de diferencia"],
        rows: r.matched.map((m): Cell[] => [m.bank.date, m.bank.op || "—", m.bank.desc, m.bank.amount, [...new Set(m.sys.map((s) => s.date))].join(" · "), m.sys[0].kind, m.sys.map(sysDoc).join(" + "), [...new Set(m.sys.map((s) => s.who))].join(" + "), m.sys.flatMap((s) => s.apptIds.map(apptCode)).join(" + ") || "—", [...new Set(m.sys.map((s) => s.method))].join(" + "), m.days]),
        money: [3] } },
    { title: `En el banco, sin registrar en el sistema (${r.bankOnly.length})`, sub: "Abonos o cargos del estado de cuenta que no tienen un cobro o pago con el mismo monto: regístralos o revisa el monto o el medio de pago",
      table: { columns: ["Fecha", "Nº de operación", "Descripción", "Tipo", "Monto (S/)"], rows: r.bankOnly.map((m): Cell[] => [m.date, m.op || "—", m.desc, m.amount > 0 ? "Abono" : "Cargo", m.amount]), total: ["Total", "", "", "", abs(r.bankOnly.map((m) => m.amount))], money: [4] } },
    { title: `En el sistema, sin ver en el banco (${r.sysOnly.length})`, sub: "Cobros o pagos registrados con un medio que va al banco, pero que no aparecen en el estado de cuenta: revisa el medio de pago, el monto o si aún no se depositó",
      table: { columns: ["Fecha", "Tipo", "Documento", "Paciente o proveedor", "Código de cita", "Medio", "Monto (S/)"], rows: r.sysOnly.map((s): Cell[] => [s.date, s.kind, sysDoc(s), s.who, s.apptIds.map(apptCode).join(" + ") || "—", s.method, s.amount]), total: ["Total", "", "", "", "", "", abs(r.sysOnly.map((s) => s.amount))], money: [6] } },
    { title: "Movimientos del sistema por medio de pago", table: methodTable },
    ...rest,
  ];
  return {
    id: "conc", title: "Conciliación bancaria",
    sub: `${ok ? "Cuadra: todo lo del banco está en el sistema y viceversa" : `${r.bankOnly.length + r.sysOnly.length} movimientos por revisar`} · estado de cuenta${i.bank.file ? ` «${i.bank.file}»` : ""}: ${bankIn.length} movimientos en el periodo${outside ? ` (${outside} fuera del periodo, no se cruzan)` : ""}`,
    summary, detail, extra,
  };
}

/** Todas las citas del periodo con su estado (la hoja "Citas" del Excel). */
export function allApptsTable(i: { appts: Appt[]; doctors: Doctor[]; range: Range }): Table {
  const doc = (id: number) => i.doctors.find((d) => d.id === id)?.full ?? "";
  return {
    columns: ["Código de cita", "Fecha", "Hora", "Paciente", "Servicio", "Doctor", "Estado", "Duración (min)", "Origen"],
    rows: i.appts.filter((a) => a.st !== "bloqueo" && inRange(a.date, i.range)).sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot)
      .map((a): Cell[] => [apptCode(a.id), a.date, hm(a.slot), a.p, a.s, doc(a.doc), STATUS[a.st], a.dur * 15, a.web ? "Reserva web" : "Clínica"]),
  };
}

/** Texto de una celda según las columnas con formato de la tabla. */
export function fmtCell(t: Table, c: number, v: Cell): string {
  if (typeof v !== "number") return String(v);
  if (t.money?.includes(c)) return "S/ " + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (t.pct?.includes(c)) return v.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%";
  return v.toLocaleString("en-US");
}
