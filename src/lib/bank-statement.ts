import { addDays, dayNumber, isISODate } from "./dates";
import { type Expense, cashDateOf } from "./expenses";
import type { PayMethod, Payment } from "./payments";

/**
 * Estado de cuenta del banco y su cruce con lo registrado en el sistema (conciliación bancaria).
 * Lee el Excel o CSV que descarga la banca por internet (BCP, BBVA, Interbank, Scotiabank…): busca la fila de títulos y reconoce
 * las columnas de fecha, descripción, número de operación y monto (una sola columna con signo, o cargo y abono por separado).
 */
export interface BankMove { date: string; desc: string; op: string; /** abono (+) o cargo (−) */ amount: number; row: number }
export interface Statement { moves: BankMove[]; errors: string[]; skipped: number }

const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Fecha de una celda: Date, número de serie de Excel, "dd/mm/aaaa", "dd-mm-aa" o "aaaa-mm-dd". */
export function parseBankDate(v: unknown): string | null {
  const iso = (y: number, m: number, d: number) => {
    const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return isISODate(s) ? s : null;
  };
  if (v instanceof Date && !isNaN(v.getTime())) return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  const s = String(v ?? "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/.exec(s);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

/** Monto de una celda: número, "1,234.56", "1.234,56", "-150.00", "(150.00)", "S/ 80". Vacío → null. */
export function parseBankAmount(v: unknown): number | null {
  if (typeof v === "number") return isFinite(v) ? round2(v) : null;
  let s = String(v ?? "").replace(/s\/\.?|pen|us\$|\$|\s/gi, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); } else if (s.startsWith("+")) s = s.slice(1);
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (lc >= 0) s = /,\d{1,2}$/.test(s) && s.split(",").length === 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = round2(Number(s));
  return neg ? -n : n;
}

/** Filas de un CSV (detecta ; , o tabulador; respeta comillas). */
export function csvRows(text: string): string[][] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const sample = lines.slice(0, 30).join("\n");
  const sep = [";", "\t", ","].map((c) => [c, sample.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  return lines.filter((l) => l.trim()).map((line) => {
    const out: string[] = [];
    let cur = "", q = false;
    for (let k = 0; k < line.length; k++) {
      const ch = line[k];
      if (q) { if (ch === '"' && line[k + 1] === '"') { cur += '"'; k++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  });
}

type Cols = { date: number; desc: number; op: number; amount: number; debit: number; credit: number };
function findColumns(h: string[]): Cols | null {
  const find = (ok: (s: string) => boolean) => h.findIndex(ok);
  const date = (() => {
    const all = h.map((s, k) => [s, k] as const).filter(([s]) => /^fecha|^f\.|^fec\b/.test(s));
    const best = all.find(([s]) => !/valuta|valor|proceso|contable/.test(s)) ?? all[0];
    return best ? best[1] : -1;
  })();
  const notSaldo = (s: string) => !/saldo/.test(s);
  const amount = find((s) => notSaldo(s) && /^(monto|importe|valor)\b/.test(s));
  const debit = find((s) => notSaldo(s) && /cargo|debito|retiro|egreso|salida/.test(s));
  const credit = find((s) => notSaldo(s) && /abono|credito|deposito|ingreso|entrada/.test(s));
  const desc = find((s) => /descrip|concepto|detalle|glosa|movimiento|referencia$/.test(s) && !/^fecha/.test(s));
  const op = find((s) => !/hora|fecha|descrip|cuenta|saldo/.test(s) && /\b(numero|nro|num)\b|n[º°o]\.?\s*(de\s*)?(operacion|op|doc)|^codigo de operacion$/.test(s));
  if (date < 0 || (amount < 0 && (debit < 0 || credit < 0))) return null;
  return { date, desc, op, amount, debit, credit };
}

/** Lee las filas del estado de cuenta (de un Excel o un CSV). */
export function parseStatement(rows: unknown[][]): Statement {
  let hi = -1, cols: Cols | null = null;
  for (let k = 0; k < Math.min(rows.length, 40) && !cols; k++) { cols = findColumns(rows[k].map(norm)); if (cols) hi = k; }
  if (!cols) return { moves: [], skipped: 0, errors: ["No encontré los títulos del estado de cuenta. Debe tener una columna «Fecha» y una de «Monto» o «Importe» (o «Cargo» y «Abono»)."] };
  const moves: BankMove[] = [];
  let skipped = 0;
  for (let k = hi + 1; k < rows.length; k++) {
    const r = rows[k];
    const date = parseBankDate(r[cols.date]);
    let amount: number | null;
    if (cols.amount >= 0) amount = parseBankAmount(r[cols.amount]);
    else {
      const d = parseBankAmount(r[cols.debit]), c = parseBankAmount(r[cols.credit]);
      amount = d || c ? round2(Math.abs(c ?? 0) - Math.abs(d ?? 0)) : null;
    }
    if (!date || amount === null || amount === 0) { if (r.some((v) => String(v ?? "").trim())) skipped++; continue; }
    moves.push({ date, amount, row: k + 1, desc: cols.desc >= 0 ? String(r[cols.desc] ?? "").trim() : "", op: cols.op >= 0 ? String(r[cols.op] ?? "").trim() : "" });
  }
  return { moves: moves.sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row), skipped, errors: moves.length ? [] : ["El archivo no tiene movimientos con fecha y monto."] };
}

/** Un movimiento registrado en el sistema que debería verse en el banco. */
export interface SysMove { key: string; kind: "Cobro" | "Pago a proveedor"; date: string; amount: number; method: PayMethod; doc: string; who: string; apptIds: number[] }
export interface Match { bank: BankMove; sys: SysMove[]; days: number }
export interface Reconciliation { matched: Match[]; bankOnly: BankMove[]; sysOnly: SysMove[] }

/**
 * Lo que el sistema dice que entró o salió por el banco en el rango: cobros (uno por comprobante y medio) y pagos a proveedores
 * (por la fecha en que se pagaron), solo con los medios que van a la cuenta (por defecto, todos menos efectivo).
 */
export function systemMoves(i: { range: { from: string; to: string }; payments: Payment[]; expenses: Expense[]; methods: readonly PayMethod[]; limaDate: (iso: string) => string }): SysMove[] {
  const inR = (d: string) => d >= i.range.from && d <= i.range.to;
  const out = new Map<string, SysMove>();
  for (const p of i.payments) {
    const d = i.limaDate(p.at);
    if (p.voided || !i.methods.includes(p.method) || !inR(d)) continue;
    const key = `c:${p.no}:${p.method}`;
    const cur = out.get(key) ?? { key, kind: "Cobro" as const, date: d, amount: 0, method: p.method, doc: p.no, who: p.patient, apptIds: [] };
    cur.amount = round2(cur.amount + p.amount);
    if (p.apptId && !cur.apptIds.includes(p.apptId)) cur.apptIds.push(p.apptId);
    out.set(key, cur);
  }
  for (const e of i.expenses) {
    const d = cashDateOf(e);
    if (e.voided || !d || !i.methods.includes(e.method) || !inR(d)) continue;
    out.set(`e:${e.id}`, { key: `e:${e.id}`, kind: "Pago a proveedor", date: d, amount: -e.amount, method: e.method, doc: `${e.docType}${e.docNo ? ` ${e.docNo}` : ""}`, who: e.supplier, apptIds: [] });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/**
 * Cruza el estado de cuenta con el sistema. Primero, uno a uno: mismo monto exacto y fecha a `tol` días o menos (gana la más cercana).
 * Luego, para los abonos que quedan, un depósito que agrupa varios cobros del mismo día y medio (el lote de la tarjeta, por ejemplo).
 */
export function reconcile(moves: BankMove[], sys: SysMove[], tol = 3): Reconciliation {
  const cents = (n: number) => Math.round(n * 100);
  const used = new Set<string>();
  const matched: Match[] = [];
  const left: BankMove[] = [];
  const gap = (a: string, b: string) => Math.abs(dayNumber(a) - dayNumber(b));
  for (const b of moves) {
    const best = sys.filter((s) => !used.has(s.key) && cents(s.amount) === cents(b.amount) && gap(s.date, b.date) <= tol)
      .sort((x, y) => gap(x.date, b.date) - gap(y.date, b.date) || x.date.localeCompare(y.date))[0];
    if (best) { used.add(best.key); matched.push({ bank: b, sys: [best], days: gap(best.date, b.date) }); } else left.push(b);
  }
  const bankOnly: BankMove[] = [];
  for (const b of left) {
    let hit: SysMove[] | undefined;
    if (b.amount > 0) {
      for (let back = 0; back <= tol && !hit; back++) {
        const day = addDays(b.date, -back);
        const groups = new Map<string, SysMove[]>();
        for (const s of sys) if (!used.has(s.key) && s.kind === "Cobro" && s.date === day) groups.set(s.method, [...(groups.get(s.method) ?? []), s]);
        hit = [...groups.values()].find((g) => g.length > 1 && cents(g.reduce((n, s) => n + s.amount, 0)) === cents(b.amount));
      }
    }
    if (hit) { hit.forEach((s) => used.add(s.key)); matched.push({ bank: b, sys: hit, days: gap(hit[0].date, b.date) }); } else bankOnly.push(b);
  }
  matched.sort((x, y) => x.bank.date.localeCompare(y.bank.date) || x.bank.row - y.bank.row);
  return { matched, bankOnly, sysOnly: sys.filter((s) => !used.has(s.key)) };
}
