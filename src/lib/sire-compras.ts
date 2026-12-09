import { isISODate, todayISO } from "./dates";
import type { DocType, Expense } from "./expenses";

/**
 * Importa la propuesta del Registro de Compras Electrónico (RCE) del SIRE de SUNAT, descargada a mano desde SOL.
 * Estructura según el Anexo 8 de la RS 112-2021/SUNAT (modificada por la RS 040-2022): campos separados por «|»,
 * el 4 es el CAR (27 caracteres), el 5 la fecha de emisión y así hasta el 25 (importe total) y el 26-27 (moneda y tipo de cambio).
 * Se leen las columnas por el nombre del encabezado y, si no hay encabezado, por su posición oficial.
 */
export interface SireRow {
  line: number;
  car: string;
  date: string;
  docType: DocType;
  docNo: string;
  ruc: string;
  supplier: string;
  amount: number;
  /** comprobante ya registrado en Egresos */
  dup: boolean;
  notes: string[];
}
export interface SireResult { rows: SireRow[]; skipped: { line: number; why: string }[]; errors: string[]; period: string }

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const money = (v: string | undefined) => {
  const s = (v ?? "").trim().replace(/\s/g, "");
  if (!s) return 0;
  const n = Number(s.includes(",") && !s.includes(".") ? s.replace(",", ".") : s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
};

/** Posición oficial (0 = campo 1) de cada dato cuando el archivo no trae encabezado. */
const POS = { period: 2, car: 3, date: 4, tipo: 6, serie: 7, nro: 9, ruc: 12, name: 13, bi1: 14, igv1: 15, bi2: 16, igv2: 17, bi3: 18, igv3: 19, nog: 20, isc: 21, icbper: 22, otros: 23, total: 24, mon: 25, tc: 26 } as const;
type Key = keyof typeof POS;
const HEAD: [Key, RegExp][] = [
  ["period", /^periodo/], ["car", /^car( |$)/], ["date", /^fecha (de )?emision/], ["tipo", /^tipo (cp|de comprobante)/], ["serie", /^serie/],
  ["nro", /^nro (cp|de comprobante|doc nro inicial)|^numero/], ["ruc", /^nro doc(umento)? identidad|^ruc (del )?proveedor/], ["name", /^(apellidos|razon social|denominacion)/],
  ["bi1", /^bi gravado dg/], ["igv1", /^igv ipm dg$/], ["bi2", /^bi gravado dgng/], ["igv2", /^igv ipm dgng/], ["bi3", /^bi gravado dng/], ["igv3", /^igv ipm dng/],
  ["nog", /^valor adq/], ["isc", /^isc/], ["icbper", /^icbper/], ["otros", /^otros trib/], ["total", /^total cp|^importe total/], ["mon", /^moneda/], ["tc", /^tipo de cambio/],
];

export function splitLine(line: string, d: string): string[] {
  if (d !== ",") return line.split(d).map((c) => c.trim().replace(/^"|"$/g, ""));
  const out: string[] = []; let cur = ""; let q = false;
  for (const ch of line) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; }
  out.push(cur.trim());
  return out;
}

/** dd/mm/aaaa o aaaa-mm-dd → aaaa-mm-dd ("" si no se entiende). */
export function sireDate(v: string): string {
  const s = v.trim();
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  const ok = (iso: string) => isISODate(iso) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;
  if (m) { const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; return ok(iso) ? iso : ""; }
  const i = s.slice(0, 10);
  return ok(i) ? i : "";
}

/** Número de comprobante en el mismo formato que usa Egresos («F001-123»). */
export const docNoSire = (serie: string, nro: string) => `${serie.trim().toUpperCase()}-${String(nro).trim().replace(/^0+(?=\d)/, "")}`;
const keyDoc = (ruc: string | undefined, docNo: string | undefined) => `${(ruc ?? "").trim()}|${(docNo ?? "").trim().toUpperCase().replace(/\s/g, "").replace(/-0+(?=\d)/, "-")}`;

const TIPOS: Record<string, DocType | undefined> = { "01": "Factura", "08": "Factura", "03": "Boleta", "02": "Recibo", "14": "Recibo" };

export function parseSire(text: string, existing: Pick<Expense, "ruc" | "docNo" | "car" | "voided">[], today = todayISO()): SireResult {
  const res: SireResult = { rows: [], skipped: [], errors: [], period: "" };
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.trim());
  if (!lines.length) { res.errors.push("El archivo está vacío."); return res; }
  const first = lines[0].l;
  const delim = ["|", "\t", ";", ","].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0];
  if (delim[1] < 20) { res.errors.push("No reconozco el archivo: la propuesta del RCE trae unas 25 columnas o más separadas por «|». Descárgala desde SOL (SIRE › Compras › Propuesta) y súbela tal cual."); return res; }
  const d = delim[0];

  const idx: Partial<Record<Key, number>> = {};
  const hdr = splitLine(first, d).map(norm);
  const hasHeader = hdr.some((h) => /^(car|periodo|fecha|ruc)/.test(h));
  let body = lines;
  if (hasHeader) {
    body = lines.slice(1);
    const carAt = hdr.findIndex((h) => /^car( |$)/.test(h));
    for (const [k, re] of HEAD) {
      const at = hdr.findIndex((h, i) => re.test(h) && (k === "name" || k === "ruc" ? i > Math.max(carAt, 0) : true));
      if (at >= 0) idx[k] = at;
    }
  }
  const col = (r: string[], k: Key) => (r[idx[k] ?? POS[k]] ?? "").trim();

  const known = new Set(existing.filter((e) => !e.voided).flatMap((e) => [e.car ? `car|${e.car}` : "", e.docNo ? keyDoc(e.ruc, e.docNo) : ""]).filter(Boolean));
  const seen = new Set<string>();
  const periods = new Set<string>();
  for (const { l, n } of body) {
    const r = splitLine(l, d);
    const car = col(r, "car"), tipo = col(r, "tipo").padStart(2, "0");
    if (r.length < 20 || !(car || tipo !== "00")) { res.skipped.push({ line: n, why: "Fila incompleta" }); continue; }
    const per = col(r, "period"); if (/^\d{6}$/.test(per)) periods.add(per);
    const docType = TIPOS[tipo];
    if (tipo === "07" || tipo === "87") { res.skipped.push({ line: n, why: `Nota de crédito ${docNoSire(col(r, "serie"), col(r, "nro"))}: regístrala a mano para no inflar el egreso` }); continue; }
    if (!docType) { res.skipped.push({ line: n, why: `Tipo de comprobante ${tipo || "—"} no admitido (solo facturas, boletas, notas de débito y recibos por honorarios)` }); continue; }
    const date = sireDate(col(r, "date"));
    if (!date || date > today || date < "2020-01-01") { res.skipped.push({ line: n, why: "Fecha de emisión no válida" }); continue; }
    const serie = col(r, "serie"), nro = col(r, "nro");
    if (!serie || !nro) { res.skipped.push({ line: n, why: "Sin serie o número" }); continue; }
    const parts = (["bi1", "igv1", "bi2", "igv2", "bi3", "igv3", "nog", "isc", "icbper", "otros"] as Key[]).map((k) => money(col(r, k)));
    let total = money(col(r, "total"));
    if (!total) total = round2(parts.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0));
    const notes: string[] = [];
    const mon = col(r, "mon").toUpperCase();
    if (mon && mon !== "PEN") {
      const tc = money(col(r, "tc"));
      if (!(tc > 0)) { res.skipped.push({ line: n, why: `Moneda ${mon} sin tipo de cambio` }); continue; }
      notes.push(`${mon} ${total.toFixed(2)} × TC ${tc}`);
      total = round2(total * tc);
    }
    if (!Number.isFinite(total) || total <= 0) { res.skipped.push({ line: n, why: "Importe total en cero o no válido" }); continue; }
    const ruc = col(r, "ruc").replace(/\D/g, ""), docNo = docNoSire(serie, nro);
    const supplier = col(r, "name") || (ruc ? `RUC ${ruc}` : "Proveedor");
    if (ruc.length !== 11) notes.push("proveedor sin RUC de 11 dígitos");
    const dupKey = keyDoc(ruc, docNo), inFile = seen.has(dupKey) || (car && seen.has(`car|${car}`));
    seen.add(dupKey); if (car) seen.add(`car|${car}`);
    res.rows.push({ line: n, car, date, docType, docNo, ruc: ruc.length === 11 ? ruc : "", supplier, amount: total, dup: inFile || known.has(dupKey) || (!!car && known.has(`car|${car}`)), notes });
  }
  res.period = periods.size === 1 ? [...periods][0] : "";
  if (!res.rows.length && !res.errors.length) res.errors.push("No encontré comprobantes importables en el archivo.");
  return res;
}
