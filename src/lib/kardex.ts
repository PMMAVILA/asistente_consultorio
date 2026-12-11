import type { InvItem, ModData } from "./mod";
import { uid } from "./mod";
import { apptCode } from "./receipts";
import { type DocSunat, TABLA12, TABLA5, TIPO_EXISTENCIA_DEFECTO, opDeMotivo, unidadSunat } from "./sunat-inventario";

/**
 * Kardex valorizado (método del promedio ponderado móvil). Cada cambio de stock deja un movimiento (entrada o salida) en el documento de módulos;
 * el saldo y el costo promedio se calculan reproduciendo los movimientos en orden, de modo que siempre cuadran con el stock actual.
 */
export interface KardexMove {
  id: string; invId: string; at: string;
  /** cantidad con signo: + entrada, − salida */ delta: number;
  motivo: string; detalle?: string; ref?: string;
  /** costo unitario de una entrada (S/) */ cost?: number; by?: string;
  /** tipo de operación (Tabla 12 de SUNAT); si falta se deduce del motivo */ op?: string;
  /** comprobante o documento que sustenta el movimiento (fecha, tipo Tabla 10, serie y número) */ doc?: DocSunat;
}
export interface Mov { q: number; cu: number; total: number }
export interface KardexRow { id?: string; op: string; doc?: DocSunat; at: string; motivo: string; detalle?: string; ref?: string; entrada?: Mov; salida?: Mov; saldo: Mov; inicial?: boolean }

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const dayOf = (iso: string) => iso.slice(0, 10);

/** Movimientos que explican la diferencia de stock entre dos versiones del inventario; se guardan junto con el cambio. */
export function withKardex(prev: ModData, next: ModData, ctx: { motivo: string; detalle?: string; ref?: string; by?: string; at?: string; op?: string; doc?: DocSunat }): ModData {
  const at = ctx.at ?? new Date().toISOString();
  const moves: KardexMove[] = [];
  for (const it of next.inv) {
    const before = prev.inv.find((x) => x.id === it.id)?.qty ?? 0;
    const delta = round2(it.qty - before);
    if (delta === 0) continue;
    moves.push({ id: uid(), invId: it.id, at, delta, motivo: ctx.motivo, ...(ctx.detalle ? { detalle: ctx.detalle } : {}), ...(ctx.ref ? { ref: ctx.ref } : {}), ...(delta > 0 && it.cost ? { cost: it.cost } : {}), ...(ctx.by ? { by: ctx.by } : {}), ...(ctx.op ? { op: ctx.op } : {}), ...(ctx.doc ? { doc: ctx.doc } : {}) });
  }
  return moves.length ? { ...next, kardex: [...(next.kardex ?? prev.kardex ?? []), ...moves] } : next;
}

/** Kardex de un producto, de la fecha más antigua a la más reciente, con saldo y costo promedio después de cada movimiento. */
export function replay(item: Pick<InvItem, "id" | "qty" | "cost">, all: KardexMove[]): KardexRow[] {
  const mine = all.map((m, i) => ({ m, i })).filter((x) => x.m.invId === item.id).sort((a, b) => a.m.at.localeCompare(b.m.at) || a.i - b.i).map((x) => x.m);
  const sum = round2(mine.reduce((n, m) => n + m.delta, 0));
  const open = round2(item.qty - sum);
  const rows: KardexRow[] = [];
  let q = 0, avg = 0;
  if (open > 0 || (open < 0 && !mine.length)) {
    // lo que había antes de llevar kardex (o cambios que no se registraron): se muestra como saldo inicial
    const cu = round4(mine.find((m) => m.delta > 0 && m.cost)?.cost ?? item.cost ?? 0);
    q = Math.max(0, open); avg = cu;
    rows.push({ op: "16", at: mine[0]?.at ?? "", motivo: "Saldo inicial", inicial: true, saldo: { q, cu: round2(avg), total: round2(q * avg) } });
  }
  for (const m of mine) {
    if (m.delta > 0) {
      const cu = round4(m.cost ?? avg);
      avg = q + m.delta > 0 ? round4((q * avg + m.delta * cu) / (q + m.delta)) : cu;
      q = round2(q + m.delta);
      rows.push({ id: m.id, op: m.op ?? opDeMotivo(m.motivo, m.delta), ...(m.doc ? { doc: m.doc } : {}), at: m.at, motivo: m.motivo, ...(m.detalle ? { detalle: m.detalle } : {}), ...(m.ref ? { ref: m.ref } : {}), entrada: { q: m.delta, cu: round2(cu), total: round2(m.delta * cu) }, saldo: { q, cu: round2(avg), total: round2(q * avg) } });
    } else {
      const out = -m.delta;
      q = round2(q - out);
      rows.push({ id: m.id, op: m.op ?? opDeMotivo(m.motivo, m.delta), ...(m.doc ? { doc: m.doc } : {}), at: m.at, motivo: m.motivo, ...(m.detalle ? { detalle: m.detalle } : {}), ...(m.ref ? { ref: m.ref } : {}), salida: { q: out, cu: round2(avg), total: round2(out * avg) }, saldo: { q, cu: round2(avg), total: round2(q * avg) } });
    }
  }
  return rows;
}

export interface KardexPeriod { anterior: Mov | null; rows: KardexRow[]; entradas: { q: number; total: number }; salidas: { q: number; total: number }; final: Mov | null }
/** Recorta el kardex a un rango de fechas (AAAA-MM-DD, con la fecha en hora de Lima ya resuelta por `dateOf`). */
export function inPeriod(rows: KardexRow[], from: string | null, to: string | null, dateOf: (iso: string) => string = dayOf): KardexPeriod {
  const d = (r: KardexRow) => (r.at ? dateOf(r.at) : "");
  const before = from ? rows.filter((r) => d(r) < from) : [];
  const within = rows.filter((r) => (!from || d(r) >= from) && (!to || d(r) <= to));
  const sum = (f: (r: KardexRow) => Mov | undefined) => ({ q: round2(within.reduce((n, r) => n + (f(r)?.q ?? 0), 0)), total: round2(within.reduce((n, r) => n + (f(r)?.total ?? 0), 0)) });
  return { anterior: before.length ? before[before.length - 1].saldo : null, rows: within, entradas: sum((r) => r.entrada), salidas: sum((r) => r.salida), final: within.length ? within[within.length - 1].saldo : before.length ? before[before.length - 1].saldo : null };
}

export interface ValorRow { id: string; code: string; n: string; u: string; qty: number; cu: number; total: number }
/** Inventario valorizado: stock actual por costo promedio ponderado de cada producto. */
export function valorizado(inv: InvItem[], moves: KardexMove[]): ValorRow[] {
  return inv.map((i) => {
    const last = replay(i, moves).at(-1)?.saldo;
    const cu = last?.cu ?? round2(i.cost ?? 0);
    return { id: i.id, code: i.code ?? "", n: i.n, u: i.u, qty: i.qty, cu, total: round2(i.qty * cu) };
  }).sort((a, b) => a.n.localeCompare(b.n, "es", { sensitivity: "base" }));
}


// ───────────── Formato oficial de SUNAT (12.1 unidades físicas · 13.1 valorizado) ─────────────
export type FormatoSunat = "13.1" | "12.1";
export const FORMATO_NOMBRE: Record<FormatoSunat, string> = {
  "13.1": "REGISTRO DE INVENTARIO PERMANENTE VALORIZADO - DETALLE DEL INVENTARIO VALORIZADO",
  "12.1": "REGISTRO DEL INVENTARIO PERMANENTE EN UNIDADES FÍSICAS - DETALLE DEL INVENTARIO PERMANENTE EN UNIDADES FÍSICAS",
};
export interface FilaSunat { fecha: string; tipo: string; serie: string; numero: string; op: string; detalle?: string; entrada?: Mov; salida?: Mov; saldo: Mov }
export interface RegistroSunat { filas: FilaSunat[]; entradas: { q: number; total: number }; salidas: { q: number; total: number }; saldoFinal: Mov | null }
export interface CabeceraSunat { clinic: string; ruc: string; razonSocial: string; establecimiento: string; periodo: string }

/**
 * Filas del registro oficial para un producto y un periodo: la primera fila es el saldo inicial (tipo de operación 16) en la columna de entradas;
 * cada movimiento lleva fecha, tipo, serie y número del documento (los movimientos internos usan tipo 00 y un correlativo) y su tipo de operación.
 */
/** Código de la cita a la que corresponde un consumo en atención (o su anulación), si el movimiento la guarda. */
const citaDe = (r: Pick<KardexRow, "motivo" | "ref">) => (r.ref && /^(Consumo en atención|Deshacer liquidación)$/.test(r.motivo) && /^\d+$/.test(r.ref) ? apptCode(Number(r.ref)) : "");

export function registroSunat(item: Pick<InvItem, "id" | "qty" | "cost">, all: KardexMove[], from: string | null, to: string | null, dateOf: (iso: string) => string = dayOf): RegistroSunat {
  const rows = replay(item, all);
  const per = inPeriod(rows, from, to, dateOf);
  const orden = new Map(all.map((m, i) => [m.id, i + 1]));
  const filas: FilaSunat[] = [];
  if (per.anterior) filas.push({ fecha: from ?? "", tipo: "00", serie: "0000", numero: "0", op: "16", detalle: "Saldo inicial", entrada: per.anterior, saldo: per.anterior });
  for (const r of per.rows) {
    const d = r.doc ?? { fecha: r.at ? dateOf(r.at) : "", tipo: "00", serie: "0000", numero: String(r.id ? orden.get(r.id) ?? 0 : 0) };
    filas.push({ fecha: d.fecha, tipo: d.tipo, serie: d.serie, numero: d.numero, op: r.op, detalle: r.inicial ? "Saldo inicial" : `${r.motivo}${citaDe(r) ? " · " + citaDe(r) : ""}${r.detalle ? " · " + r.detalle : ""}`, ...(r.entrada ? { entrada: r.entrada } : {}), ...(r.salida ? { salida: r.salida } : {}), ...(r.inicial ? { entrada: r.saldo } : {}), saldo: r.saldo });
  }
  const totE = filas.reduce((a, f) => ({ q: a.q + (f.entrada?.q ?? 0), total: a.total + (f.entrada?.total ?? 0) }), { q: 0, total: 0 });
  const totS = filas.reduce((a, f) => ({ q: a.q + (f.salida?.q ?? 0), total: a.total + (f.salida?.total ?? 0) }), { q: 0, total: 0 });
  return { filas, entradas: { q: round2(totE.q), total: round2(totE.total) }, salidas: { q: round2(totS.q), total: round2(totS.total) }, saldoFinal: per.final };
}

/** Datos de cabecera del producto que pide el formato: código y tipo de existencia (Tabla 5), descripción, unidad (Tabla 6) y método de valuación. */
export function cabeceraProducto(item: Pick<InvItem, "code" | "n" | "u" | "tipo">) {
  const tipo = item.tipo ?? TIPO_EXISTENCIA_DEFECTO, un = unidadSunat(item.u);
  return { codigo: item.code ?? "", tipo, tipoNombre: TABLA5[tipo], descripcion: item.n, unidad: un.code, unidadNombre: un.nombre, metodo: "PROMEDIO PONDERADO" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qf = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const fechaCorta = (iso: string) => (iso ? dayOf(iso).split("-").reverse().join("/") : "");

function tablaHtml(fmt: FormatoSunat, r: RegistroSunat): string {
  const val = fmt === "13.1";
  const cel = (m?: Mov) => (m ? (val ? `<td class="r">${qf(m.q)}</td><td class="r">${n2(m.cu)}</td><td class="r">${n2(m.total)}</td>` : `<td class="r">${qf(m.q)}</td>`) : val ? "<td></td><td></td><td></td>" : "<td></td>");
  const span = val ? 3 : 1;
  const body = r.filas.map((f) => `<tr><td class="f">${fechaCorta(f.fecha)}</td><td class="c">${esc(f.tipo)}</td><td class="c">${esc(f.serie)}</td><td class="c">${esc(f.numero)}</td><td class="c">${esc(f.op)}${f.detalle ? `<div class="d">${esc(f.detalle)}</div>` : ""}</td>${cel(f.entrada)}${cel(f.salida)}${cel(f.saldo)}</tr>`).join("");
  const tot = `<tr class="t"><td colspan="5">TOTALES</td>${val ? `<td class="r">${qf(r.entradas.q)}</td><td></td><td class="r">${n2(r.entradas.total)}</td><td class="r">${qf(r.salidas.q)}</td><td></td><td class="r">${n2(r.salidas.total)}</td><td colspan="3"></td>` : `<td class="r">${qf(r.entradas.q)}</td><td class="r">${qf(r.salidas.q)}</td><td></td>`}</tr>`;
  const sub = val ? "<th>CANTIDAD</th><th>COSTO UNITARIO</th><th>COSTO TOTAL</th>" : "<th>CANTIDAD</th>";
  return `<table><thead><tr><th colspan="4">DOCUMENTO DE TRASLADO, COMPROBANTE DE PAGO, DOCUMENTO INTERNO O SIMILAR</th><th rowspan="2">TIPO DE OPERACIÓN (TABLA 12)</th><th colspan="${span}">ENTRADAS</th><th colspan="${span}">SALIDAS</th><th colspan="${span}">SALDO FINAL</th></tr><tr><th>FECHA</th><th>TIPO (TABLA 10)</th><th>SERIE</th><th>NÚMERO</th>${sub}${sub}${sub}</tr></thead><tbody>${body || `<tr><td colspan="${5 + span * 3}" style="text-align:center;color:#888;padding:14px">Sin movimientos en este periodo.</td></tr>`}${tot}</tbody></table>`;
}

/** Hoja del registro oficial (Formato 13.1 o 12.1) de uno o varios productos, lista para imprimir o guardar en PDF (un producto por hoja). */
export function registroHtml(fmt: FormatoSunat, cab: CabeceraSunat, productos: { item: Pick<InvItem, "code" | "n" | "u" | "tipo">; registro: RegistroSunat }[]): string {
  const hojas = productos.map(({ item, registro }) => {
    const c = cabeceraProducto(item);
    return `<section><h1>FORMATO ${fmt}: "${esc(FORMATO_NOMBRE[fmt])}"</h1><table class="cab"><tr><td>PERÍODO</td><td>${esc(cab.periodo)}</td></tr><tr><td>RUC</td><td>${esc(cab.ruc) || "—"}</td></tr><tr><td>APELLIDOS Y NOMBRES, DENOMINACIÓN O RAZÓN SOCIAL</td><td>${esc(cab.razonSocial || cab.clinic) || "—"}</td></tr><tr><td>ESTABLECIMIENTO (1)</td><td>${esc(cab.establecimiento) || "—"}</td></tr><tr><td>CÓDIGO DE LA EXISTENCIA</td><td>${esc(c.codigo) || "—"}</td></tr><tr><td>TIPO DE EXISTENCIA (TABLA 5)</td><td>${c.tipo} · ${esc(c.tipoNombre)}</td></tr><tr><td>DESCRIPCIÓN</td><td>${esc(c.descripcion)}</td></tr><tr><td>CÓDIGO DE LA UNIDAD DE MEDIDA (TABLA 6)</td><td>${c.unidad} · ${esc(c.unidadNombre)}</td></tr>${fmt === "13.1" ? `<tr><td>MÉTODO DE VALUACIÓN</td><td>${c.metodo}</td></tr>` : ""}</table>${tablaHtml(fmt, registro)}</section>`;
  }).join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Formato ${fmt} · ${esc(cab.clinic)}</title><style>
@page{size:A4 landscape;margin:10mm}body{font-family:Arial,sans-serif;color:#111;margin:0;font-size:11px}section{page-break-after:always;padding:6px}section:last-child{page-break-after:auto}h1{font-size:13px;margin:0 0 8px;text-align:center}
table{width:100%;border-collapse:collapse}table.cab{width:auto;margin-bottom:10px}table.cab td{border:0;padding:1px 10px 1px 0;font-size:11px}table.cab td:first-child{font-weight:700}
th,td{border:1px solid #666;padding:3px 5px;vertical-align:top}th{background:#e8eef7;font-size:9.5px}td.r{text-align:right;white-space:nowrap}td.f,td.c{white-space:nowrap}td.c{text-align:center}.d{color:#666;font-size:9px;white-space:normal}tr.t td{font-weight:700;background:#f1f5f9}
</style></head><body>${hojas}<script>onload=()=>setTimeout(()=>print(),400)</script></body></html>`;
}

export { TABLA12 };
