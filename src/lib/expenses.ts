"use client";
import { docDeCompra } from "./sunat-inventario";
import { withKardex } from "./kardex";
import type { PatientFile } from "./clinical";
import { isISODate, todayISO } from "./dates";
import { newId } from "./ids";
import { type InvItem, modStore, saveMod, uid } from "./mod";
import type { PayMethod } from "./payments";
import { defineStore } from "./store";

/** Egresos: registro de compras. Un suministro entra al inventario (suma stock y actualiza el costo); un servicio o tercero se registra por categoría. */
export const EXPENSE_CATEGORIES = [
  "Alquiler", "Luz y agua", "Internet y teléfono", "Honorarios y servicios profesionales", "Laboratorio dental",
  "Mantenimiento y reparaciones", "Publicidad y marketing", "Impuestos y tasas", "Limpieza", "Otros servicios",
] as const;
export const SUPPLY_CATEGORY = "Suministros";
export const DOC_TYPES = ["Factura", "Boleta", "Recibo", "Sin comprobante"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export type ExpenseKind = "suministro" | "servicio";

/** Un producto de la compra. `invId` apunta al inventario; si el producto era nuevo se crea con la compra (`isNew`). */
export interface ExpenseLine { invId?: string; name: string; u: string; qty: number; unitCost: number; isNew?: boolean; /** tipo de existencia (Tabla 5) del producto nuevo */ tipo?: InvItem["tipo"] }
export interface Expense {
  id: number;
  /** fecha del gasto (AAAA-MM-DD): puede ser anterior a hoy */
  date: string;
  /** instante del registro */
  at: string;
  kind: ExpenseKind;
  category: string;
  supplier: string;
  ruc?: string;
  docType: DocType;
  docNo?: string;
  concept: string;
  lines?: ExpenseLine[];
  amount: number;
  method: PayMethod;
  note?: string;
  /** CAR del SIRE (27 caracteres) cuando la compra vino de la propuesta de SUNAT */
  car?: string;
  /** anulado: no cuenta en reportes y devuelve el stock */
  voided?: boolean;
  by?: string;
  /** capturas o PDF de la transferencia (evidencia de bancarización) */
  evidence?: PatientFile[];
}

/** Ley de bancarización: desde S/ 2,000 (o US$ 500) el pago debe hacerse por medio bancario y quedar sustentado. */
export const BANK_LIMIT = 2000;
export const needsEvidence = (amount: number) => amount >= BANK_LIMIT;
/** Compras que exigen evidencia y aún no la tienen. */
export const missingEvidence = (l: Expense[]) => l.filter((e) => !e.voided && needsEvidence(e.amount) && !e.evidence?.length);
export function setEvidence(id: number, fn: (cur: PatientFile[]) => PatientFile[]) {
  expensesStore.update((l) => l.map((x) => (x.id === id ? { ...x, evidence: fn(x.evidence ?? []) } : x)));
}

export const expensesStore = defineStore<Expense[]>("da-expenses-v1", () => [], { remote: { name: "expenses", empty: () => [] } });

const round2 = (n: number) => Math.round(n * 100) / 100;
export const lineTotal = (l: Pick<ExpenseLine, "qty" | "unitCost">) => round2(l.qty * l.unitCost);
export const linesTotal = (lines: Pick<ExpenseLine, "qty" | "unitCost">[]) => round2(lines.reduce((n, l) => n + lineTotal(l), 0));

export interface ExpenseInput {
  date: string; kind: ExpenseKind; category?: string; supplier: string; ruc?: string; docType: DocType; docNo?: string; concept?: string;
  lines?: ExpenseLine[]; /** solo servicios: el monto total */ amount?: number; method: PayMethod; note?: string; by?: string; car?: string; evidence?: PatientFile[];
}

/** Revisa una compra antes de guardarla: devuelve el mensaje de error o "" si está bien. */
export function validateExpense(i: ExpenseInput, inv: InvItem[] = [], today = todayISO()): string {
  if (!isISODate(i.date) || i.date > today) return "La fecha de la compra no puede ser futura";
  if (i.date < "2020-01-01") return "La fecha de la compra es demasiado antigua";
  if (i.supplier.trim().length < 2) return "Indica el proveedor";
  if (i.ruc && !/^\d{11}$/.test(i.ruc.trim())) return "El RUC debe tener 11 dígitos";
  if (!DOC_TYPES.includes(i.docType)) return "Elige el tipo de comprobante";
  if (i.docType !== "Sin comprobante" && !(i.docNo ?? "").trim()) return "Indica el número del comprobante (o elige «Sin comprobante»)";
  if (i.kind === "suministro") {
    if (!i.lines?.length) return "Agrega al menos un producto";
    for (const l of i.lines) {
      if (l.name.trim().length < 2) return "Cada producto necesita un nombre";
      if (!(l.qty > 0)) return `La cantidad de «${l.name || "producto"}» debe ser mayor a 0`;
      if (!(l.unitCost > 0)) return `El costo de «${l.name || "producto"}» debe ser mayor a S/ 0`;
      if (l.invId && !inv.some((x) => x.id === l.invId)) return `«${l.name}» ya no está en el inventario: elígelo de nuevo`;
      if (!l.invId && !l.u.trim()) return `Indica la unidad de «${l.name}» (caja, frasco, unidad…)`;
    }
    return evidenceError(i, linesTotal(i.lines));
  }
  if (!i.category || !(EXPENSE_CATEGORIES as readonly string[]).includes(i.category)) return "Elige la categoría del servicio";
  if ((i.concept ?? "").trim().length < 3) return "Describe el servicio o gasto";
  if (!(Number(i.amount) > 0)) return "El monto debe ser mayor a S/ 0";
  return evidenceError(i, Number(i.amount));
}

/** Desde el límite de bancarización la evidencia es obligatoria (las compras que vienen del SIRE se completan después desde su detalle). */
function evidenceError(i: ExpenseInput, total: number): string {
  if (i.car || !needsEvidence(total) || i.evidence?.length) return "";
  return `Desde S/ ${BANK_LIMIT.toLocaleString("en-US")} (o US$ 500) la ley de bancarización exige sustentar el pago: adjunta la captura o el PDF de la transferencia`;
}

/** Registra la compra. Si es un suministro, suma el stock y actualiza el costo de cada producto (los nuevos se crean en el inventario). */
export function addExpense(i: ExpenseInput, today = todayISO()): Expense {
  const inv = modStore.get().inv;
  const err = validateExpense(i, inv, today);
  if (err) throw new Error(err);
  let lines: ExpenseLine[] | undefined;
  const eid = newId();
  if (i.kind === "suministro") {
    const next = inv.map((x) => ({ ...x }));
    lines = i.lines!.map((l) => {
      const base = { name: l.name.trim(), u: l.u.trim(), qty: l.qty, unitCost: round2(l.unitCost) };
      const hit = l.invId ? next.find((x) => x.id === l.invId) : undefined;
      if (hit) { hit.qty = round2(hit.qty + l.qty); hit.cost = base.unitCost; return { ...base, invId: hit.id, u: hit.u }; }
      const made: InvItem = { id: uid(), n: base.name, u: base.u, qty: l.qty, min: 0, venc: "", cost: base.unitCost, ...(l.tipo ? { tipo: l.tipo } : {}) };
      next.push(made);
      return { ...base, invId: made.id, isNew: true };
    });
    const prev = modStore.get();
    saveMod(withKardex(prev, { ...prev, inv: next }, { motivo: "Compra", op: "02", doc: docDeCompra(i.docType, i.docNo, i.date), detalle: `${i.supplier.trim()}${i.docNo?.trim() ? ` · ${i.docType} ${i.docNo.trim()}` : ""}`, ref: String(eid), ...(i.by ? { by: i.by } : {}) }));
  }
  const amount = i.kind === "suministro" ? linesTotal(lines!) : round2(Number(i.amount));
  const e: Expense = {
    id: eid, date: i.date, at: new Date().toISOString(), kind: i.kind,
    category: i.kind === "suministro" ? SUPPLY_CATEGORY : i.category!, supplier: i.supplier.trim(), ...(i.ruc?.trim() ? { ruc: i.ruc.trim() } : {}),
    docType: i.docType, ...(i.docNo?.trim() ? { docNo: i.docNo.trim() } : {}),
    concept: i.kind === "suministro" ? lines!.map((l) => `${l.name} ×${l.qty}`).join(", ") : i.concept!.trim(),
    ...(lines ? { lines } : {}), amount, method: i.method, ...(i.note?.trim() ? { note: i.note.trim() } : {}), ...(i.by ? { by: i.by } : {}), ...(i.car ? { car: i.car } : {}),
    ...(i.evidence?.length ? { evidence: i.evidence } : {}),
  };
  expensesStore.update((l) => [...l, e]);
  return e;
}

/** Mueve el stock de una compra (signo +1 suma, −1 resta sin bajar de 0). Los productos que ya no existan se ignoran. */
function moveStock(e: Expense, sign: 1 | -1) {
  if (e.kind !== "suministro" || !e.lines?.length) return;
  const m = modStore.get();
  const next = m.inv.map((x) => {
    const line = e.lines!.find((l) => l.invId === x.id);
    return line ? { ...x, qty: Math.max(0, round2(x.qty + sign * line.qty)) } : x;
  });
  saveMod(withKardex(m, { ...m, inv: next }, { motivo: sign < 0 ? "Anulación de compra" : "Compra restablecida", op: sign < 0 ? "99" : "02", doc: docDeCompra(e.docType, e.docNo, e.date), detalle: e.supplier, ref: String(e.id) }));
}

/** Anula una compra (error de registro): ya no cuenta en reportes y su stock se devuelve. Se puede restablecer. */
export function voidExpense(e: Expense) {
  const cur = expensesStore.get().find((x) => x.id === e.id);
  if (!cur || cur.voided) return;
  moveStock(cur, -1);
  expensesStore.update((l) => l.map((x) => (x.id === e.id ? { ...x, voided: true } : x)));
}
export function restoreExpense(e: Expense) {
  const cur = expensesStore.get().find((x) => x.id === e.id);
  if (!cur || !cur.voided) return;
  moveStock(cur, 1);
  expensesStore.update((l) => l.map((x) => (x.id === e.id ? { ...x, voided: false } : x)));
}

/** Compras vigentes dentro de un rango de fechas del gasto. */
export const liveExpenses = (l: Expense[], range?: { from: string; to: string } | null) => l.filter((e) => !e.voided && (!range || (e.date >= range.from && e.date <= range.to)));
export const sumExpenses = (l: Expense[]) => round2(l.reduce((n, e) => n + (e.voided ? 0 : e.amount), 0));

/** Registra de una vez las compras elegidas de la propuesta SIRE (servicio o tercero por clasificar, con su CAR para no repetirlas). */
export function importSireRows(rows: { date: string; docType: DocType; docNo: string; ruc: string; supplier: string; amount: number; car: string; notes: string[] }[], opts: { category: string; method: PayMethod; by?: string }, today = todayISO()): number {
  let n = 0;
  for (const r of rows) {
    addExpense({ date: r.date, kind: "servicio", category: opts.category, supplier: r.supplier, ruc: r.ruc, docType: r.docType, docNo: r.docNo, concept: "Compra según SIRE (por clasificar)", amount: r.amount, method: opts.method, note: ["Importada del SIRE", ...r.notes].join(" · "), ...(opts.by ? { by: opts.by } : {}), ...(r.car ? { car: r.car } : {}) }, today);
    n++;
  }
  return n;
}
