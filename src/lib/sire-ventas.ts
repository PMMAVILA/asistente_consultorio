import { isISODate } from "./dates";
import { money, norm, round2, sireDate, splitLine } from "./sire-compras";

/**
 * Propuesta del Registro de Ventas e Ingresos Electrónico (RVIE) del SIRE, descargada de SOL.
 * Estructura según el Anexo III de la RS 138-2023/SUNAT: campos separados por «|»; 4 = CAR, 5 = fecha de emisión, 7 = tipo de comprobante,
 * 8-9 = serie y número, 12-13 = documento y nombre del cliente, 15-25 = bases e impuestos, 26 = total, 27-28 = moneda y tipo de cambio.
 * Se compara con lo cobrado en la plataforma para detectar días con cobros sin comprobante (o comprobantes sin cobro registrado).
 */
export interface SireVenta { line: number; car: string; date: string; tipo: string; docNo: string; cliente: string; total: number }
export interface SireVentasResult { rows: SireVenta[]; skipped: { line: number; why: string }[]; errors: string[]; period: string }

const POS = { period: 2, car: 3, date: 4, tipo: 6, serie: 7, nro: 8, name: 12, total: 25, mon: 26, tc: 27 } as const;
type Key = keyof typeof POS;
const HEAD: [Key, RegExp][] = [
  ["period", /^periodo/], ["car", /^car( |$)/], ["date", /^fecha (de )?emision/], ["tipo", /^tipo (cp|de comprobante)/], ["serie", /^serie/],
  ["nro", /^nro (cp|de comprobante|doc nro inicial)|^numero|^nro cp o doc/], ["name", /^(apellidos|razon social|denominacion)/], ["total", /^total cp|^importe total/], ["mon", /^moneda/], ["tc", /^tipo (de )?cambio/],
];

export function parseSireVentas(text: string, today: string): SireVentasResult {
  const res: SireVentasResult = { rows: [], skipped: [], errors: [], period: "" };
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.trim());
  if (!lines.length) { res.errors.push("El archivo está vacío."); return res; }
  const best = ["|", "\t", ";", ","].map((d) => [d, lines[0].l.split(d).length] as const).sort((a, b) => b[1] - a[1])[0];
  if (best[1] < 25) { res.errors.push("No reconozco el archivo: la propuesta del RVIE trae unas 25 columnas o más separadas por «|». Descárgala desde SOL (SIRE › Ventas › Propuesta) y súbela tal cual."); return res; }
  const d = best[0];
  const hdr = splitLine(lines[0].l, d).map(norm);
  const hasHeader = hdr.some((h) => /^(car|periodo|fecha|ruc)/.test(h));
  const idx: Partial<Record<Key, number>> = {};
  let body = lines;
  if (hasHeader) {
    body = lines.slice(1);
    const carAt = hdr.findIndex((h) => /^car( |$)/.test(h));
    for (const [k, re] of HEAD) { const at = hdr.findIndex((h, i) => re.test(h) && (k !== "name" || i > Math.max(carAt, 0))); if (at >= 0) idx[k] = at; }
  }
  const col = (r: string[], k: Key) => (r[idx[k] ?? POS[k]] ?? "").trim();
  const periods = new Set<string>();
  for (const { l, n } of body) {
    const r = splitLine(l, d);
    const tipo = col(r, "tipo").padStart(2, "0"), serie = col(r, "serie"), nro = col(r, "nro");
    if (r.length < 25 || !serie || !nro) { res.skipped.push({ line: n, why: "Fila incompleta" }); continue; }
    const date = sireDate(col(r, "date"));
    if (!date || !isISODate(date) || date > today || date < "2020-01-01") { res.skipped.push({ line: n, why: "Fecha de emisión no válida" }); continue; }
    const per = col(r, "period"); if (/^\d{6}$/.test(per)) periods.add(per);
    let total = money(col(r, "total"));
    if (!Number.isFinite(total)) { res.skipped.push({ line: n, why: "Importe total no válido" }); continue; }
    const mon = col(r, "mon").toUpperCase();
    if (mon && mon !== "PEN") { const tc = money(col(r, "tc")); if (!(tc > 0)) { res.skipped.push({ line: n, why: `Moneda ${mon} sin tipo de cambio` }); continue; } total = round2(total * tc); }
    res.rows.push({ line: n, car: col(r, "car"), date, tipo, docNo: `${serie.toUpperCase()}-${nro.replace(/^0+(?=\d)/, "")}`, cliente: col(r, "name") || "Cliente varios", total: round2(total) });
  }
  res.period = periods.size === 1 ? [...periods][0] : "";
  if (!res.rows.length && !res.errors.length) res.errors.push("No encontré comprobantes en el archivo.");
  return res;
}

export interface ConcDay { date: string; sire: number; plataforma: number; diff: number; docs: number }
export interface Conciliacion { month: string; days: ConcDay[]; sire: number; plataforma: number; diff: number }

/** Compara por día lo emitido según SUNAT con lo cobrado en la plataforma (cobros vigentes), dentro del mes de la propuesta. Las notas de crédito (07) restan. */
export function conciliar(rows: SireVenta[], pays: { at: string; amount: number; voided?: boolean }[], dateOf: (at: string) => string, month?: string): Conciliacion {
  const m = month && /^\d{6}$/.test(month) ? `${month.slice(0, 4)}-${month.slice(4)}` : (rows[0]?.date ?? "").slice(0, 7);
  const map = new Map<string, ConcDay>();
  const day = (date: string) => { let x = map.get(date); if (!x) { x = { date, sire: 0, plataforma: 0, diff: 0, docs: 0 }; map.set(date, x); } return x; };
  for (const r of rows) {
    if (!r.date.startsWith(m)) continue;
    const x = day(r.date); const sign = r.tipo === "07" || r.tipo === "87" ? -1 : 1;
    x.sire = round2(x.sire + sign * Math.abs(r.total)); x.docs++;
  }
  for (const p of pays) {
    if (p.voided) continue;
    const dt = dateOf(p.at); if (!dt.startsWith(m)) continue;
    const x = day(dt); x.plataforma = round2(x.plataforma + p.amount);
  }
  const days = [...map.values()].map((x) => ({ ...x, diff: round2(x.plataforma - x.sire) })).sort((a, b) => a.date.localeCompare(b.date));
  const sire = round2(days.reduce((s, x) => s + x.sire, 0)), plataforma = round2(days.reduce((s, x) => s + x.plataforma, 0));
  return { month: m, days, sire, plataforma, diff: round2(plataforma - sire) };
}
