"use client";
import { useState } from "react";
import { MONTHS_LONG, labelLong, labelShort, todayISO } from "@/lib/dates";
import { DOC_TYPES, EXPENSE_CATEGORIES, type DocType, type Expense, type ExpenseKind, type ExpenseLine, addExpense, expensesStore, isPayable, lineTotal, linesTotal, liveExpenses, payExpense, restoreExpense, sumExpenses, unpayExpense, voidExpense } from "@/lib/expenses";
import { useToday } from "@/lib/hooks";
import { type InvItem, money0, useMod } from "@/lib/mod";
import { PAY_METHODS, type PayMethod } from "@/lib/payments";
import { useCanFixPayments } from "@/lib/payment-perms";
import { periodRange } from "@/lib/reports";
import { currentUser, sessionStore } from "@/lib/session";
import { toast } from "@/lib/toast";
import { ImportSire } from "./ImportSire";
import { Actions, ChipField, G, ListField, ModuleLayout, N, type Row, SheetSub, TextField, W } from "./kit";

type Sel = null | { mode: "new" | "sire" } | { id: number };
const FILTERS = ["Hoy", "Semana", "Mes", "Año"];
const KINDS = ["Suministro (inventario)", "Servicio o tercero"] as const;
const PAYS = ["Pagada", "Al crédito (por pagar)"] as const;
const dateBox: React.CSSProperties = { height: 48, borderRadius: 12, border: "1px solid var(--line)", padding: "0 14px", fontSize: 16, background: "var(--surface)", color: "inherit", fontFamily: "inherit" };
const fmtDate = (iso: string) => labelShort(iso);

/**
 * Egresos: registro de compras. Un suministro entra al inventario (suma stock y actualiza el costo); un servicio o un tercero
 * (alquiler, luz, laboratorio, honorarios…) se registra por categoría. Todo egreso tiene fecha, proveedor, comprobante y método de pago.
 */
export function Egresos() {
  const today = useToday();
  const [list] = expensesStore.useStore();
  const [chip, setChip] = useState(2);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);
  const { data: md } = useMod();
  const [ses] = sessionStore.useStore();
  const user = currentUser(ses, md);

  const range = !today ? null : chip === 0 ? { from: today, to: today } : periodRange(today, ([0, 0, 1, 2] as const)[chip] ?? 1);
  const inPeriod = list.filter((e) => !range || (e.date >= range.from && e.date <= range.to));
  const live = liveExpenses(inPeriod);
  const match = (e: Expense) => !q.trim() || `${e.supplier} ${e.concept} ${e.category} ${e.docNo ?? ""} ${e.ruc ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
  const rows: Row[] = inPeriod.filter(match).slice().sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).map((e) => ({
    id: String(e.id), t: `${e.supplier} · ${e.concept}`, badge: e.voided ? "Anulado" : isPayable(e) ? `Por pagar ${money0(e.amount)}` : money0(e.amount), tone: e.voided ? N : isPayable(e) ? W : e.kind === "suministro" ? G : W,
    sub: `${fmtDate(e.date)} · ${e.docType}${e.docNo ? ` ${e.docNo}` : ""} · ${e.category} · ${isPayable(e) ? `al crédito, vence ${fmtDate(e.due!)}` : e.paidOn ? `pagada ${fmtDate(e.paidOn)} con ${e.method}` : e.method}${e.voided ? ` · ${money0(e.amount)} anulado` : ""}`,
  }));
  const supplies = sumExpenses(live.filter((e) => e.kind === "suministro")), services = sumExpenses(live.filter((e) => e.kind === "servicio"));
  const label = !today ? "" : chip === 0 ? labelLong(today).replace(/^./, (c) => c.toUpperCase()) : chip === 1 ? `${labelShort(range!.from)} al ${labelShort(range!.to)}` : chip === 2 ? `${MONTHS_LONG[Number(today.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} ${today.slice(0, 4)}` : `Año ${today.slice(0, 4)}`;
  const cur = sel && "id" in sel ? list.find((e) => e.id === sel.id) : undefined;
  const payable = sumExpenses(list.filter(isPayable));

  return (
    <ModuleLayout title="Egresos" sub={`${label} · ${live.length} ${live.length === 1 ? "compra" : "compras"}`}
      kpis={[{ l: "Egresos del periodo", v: money0(sumExpenses(live)), c: "var(--error-fg)" }, { l: "Suministros", v: money0(supplies) }, { l: "Servicios y terceros", v: money0(services) }, { l: "Por pagar (a hoy)", v: money0(payable), c: payable ? "var(--warning-fg)" : undefined }]}
      chips={FILTERS} chip={chip} onChip={setChip} query={q} onQuery={setQ} cta="Registrar compra" onCta={() => setSel({ mode: "new" })} extra={{ label: "Importar SIRE", icon: "upload", onClick: () => setSel({ mode: "sire" }) }} rows={rows}
      emptyHint="Aún no hay egresos en este periodo. Registra una compra: si es un suministro, el stock del inventario sube solo."
      onOpen={(id) => setSel({ id: Number(id) })} onClose={() => setSel(null)} panelTitle={sel && "mode" in sel ? (sel.mode === "sire" ? "Importar compras del SIRE" : "Registrar compra") : cur ? `${cur.supplier}` : ""}
      panel={sel && "mode" in sel ? (sel.mode === "sire" ? <ImportSire onDone={() => setSel(null)} by={user?.nom} /> : <NewExpense onDone={() => setSel(null)} />) : cur ? <ExpenseDetail key={cur.id + String(cur.voided) + (cur.paidOn ?? "")} e={cur} /> : null} />
  );
}

interface LineState { key: number; src: "Del inventario" | "Producto nuevo"; inv: string[]; name: string; u: string; qty: string; cost: string }
const newLine = (key: number): LineState => ({ key, src: "Del inventario", inv: [], name: "", u: "", qty: "", cost: "" });
const num = (v: string) => parseFloat(v.replace(",", "."));

function NewExpense({ onDone }: { onDone: () => void }) {
  const { data: d } = useMod();
  const [session] = sessionStore.useStore();
  const user = currentUser(session, d);
  const [kind, setKind] = useState<(typeof KINDS)[number]>(KINDS[0]);
  const [f, setF] = useState({ date: todayISO(), supplier: "", ruc: "", docType: "Factura" as DocType, docNo: "", category: "", concept: "", amount: "", method: "Efectivo" as PayMethod, note: "" });
  const [lines, setLines] = useState<LineState[]>([newLine(1)]);
  const [pay, setPay] = useState<(typeof PAYS)[number]>(PAYS[0]);
  const [due, setDue] = useState("");
  const credit = pay === PAYS[1];
  const [err, setErr] = useState("");
  const supply = kind === KINDS[0];
  const patch = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr(""); };
  const patchLine = (key: number, p: Partial<LineState>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l))); setErr(""); };
  const items = d.inv.map((x: InvItem) => ({ v: x.id, t: x.n, r: `stock ${x.qty} ${x.u}` }));

  const asLines = (): ExpenseLine[] => lines.map((l) => {
    const hit = l.src === "Del inventario" ? d.inv.find((x) => x.id === l.inv[0]) : undefined;
    return { ...(hit ? { invId: hit.id } : {}), name: hit?.n ?? l.name, u: hit?.u ?? l.u, qty: num(l.qty) || 0, unitCost: num(l.cost) || 0 };
  });
  const total = supply ? linesTotal(asLines()) : num(f.amount) || 0;

  function save() {
    try {
      const e = addExpense({
        date: f.date, kind: supply ? "suministro" : "servicio", supplier: f.supplier, ruc: f.ruc, docType: f.docType, docNo: f.docNo, method: f.method, note: f.note, by: user?.nom, ...(credit ? { due: due || "" } : {}),
        ...(supply ? { lines: asLines() } : { category: f.category, concept: f.concept, amount: num(f.amount) }),
      });
      toast(`Compra registrada${credit ? " al crédito" : ""} · ${money0(e.amount)}${supply ? " · el stock del inventario ya se actualizó" : ""}`);
      onDone();
    } catch (x) { setErr(x instanceof Error ? x.message : "No se pudo registrar la compra"); }
  }

  return (
    <>
      <SheetSub sub="Registra lo que se compró o se pagó. Si es un suministro, entra al inventario; si es un servicio, queda por categoría." />
      <ChipField label="¿Qué se compró?" value={kind} options={KINDS} onChange={(k) => { setKind(k); setErr(""); }} />
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>Fecha de la compra (puede ser anterior)
        <input type="date" aria-label="Fecha de la compra" value={f.date} max={todayISO()} onChange={(e) => patch({ date: e.target.value || todayISO() })} style={dateBox} />
      </label>
      <TextField label="Proveedor" value={f.supplier} onChange={(v) => patch({ supplier: v })} />
      <TextField label="RUC del proveedor (opcional, 11 dígitos)" value={f.ruc} num onChange={(v) => patch({ ruc: v.replace(/\D/g, "").slice(0, 11) })} />
      <ChipField label="Comprobante" value={f.docType} options={DOC_TYPES} onChange={(v) => patch({ docType: v })} />
      {f.docType !== "Sin comprobante" && <TextField label="Número del comprobante (ej. F001-123)" value={f.docNo} onChange={(v) => patch({ docNo: v })} />}

      {supply ? (
        <>
          {lines.map((l, i) => (
            <div key={l.key} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
              <b style={{ fontSize: 14 }}>Producto {i + 1}</b>
              <ChipField label="Producto" value={l.src} options={["Del inventario", "Producto nuevo"] as const} onChange={(src) => patchLine(l.key, { src })} />
              {l.src === "Del inventario"
                ? <ListField label="Elige del inventario" value={l.inv} onChange={(inv) => patchLine(l.key, { inv })} items={items} maxShown={6} hint="Escribe parte del nombre" />
                : (<><TextField label="Nombre del producto nuevo" value={l.name} onChange={(v) => patchLine(l.key, { name: v })} /><TextField label="Unidad (caja, frasco, unidad…)" value={l.u} onChange={(v) => patchLine(l.key, { u: v })} /></>)}
              <TextField label="Cantidad comprada" value={l.qty} num onChange={(v) => patchLine(l.key, { qty: v })} />
              <TextField label="Costo por unidad (S/)" value={l.cost} num onChange={(v) => patchLine(l.key, { cost: v })} />
              <span className="tnum" style={{ fontSize: 13, color: "var(--ink-500)" }}>Subtotal: <b style={{ color: "var(--ink-900)" }}>{money0(lineTotal({ qty: num(l.qty) || 0, unitCost: num(l.cost) || 0 }))}</b></span>
              {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} style={{ alignSelf: "flex-start", cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontSize: 13, fontFamily: "inherit", padding: "4px 0" }}>Quitar este producto</button>}
            </div>
          ))}
          <button type="button" onClick={() => setLines((ls) => [...ls, newLine(Math.max(0, ...ls.map((x) => x.key)) + 1)])} style={{ cursor: "pointer", minHeight: 44, borderRadius: 12, border: 0, background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--line)", fontWeight: 700, fontSize: 14, fontFamily: "inherit" }}>+ Agregar otro producto</button>
        </>
      ) : (
        <>
          <ListField label="Categoría" value={f.category ? [f.category] : []} onChange={(v) => patch({ category: v[0] ?? "" })} items={EXPENSE_CATEGORIES.map((c) => ({ v: c, t: c }))} />
          <TextField label="Descripción (ej. Alquiler de noviembre)" value={f.concept} onChange={(v) => patch({ concept: v })} />
          <TextField label="Monto total (S/)" value={f.amount} num onChange={(v) => patch({ amount: v })} />
        </>
      )}

      <ChipField label="¿Ya se pagó al proveedor?" value={pay} options={PAYS} onChange={(v) => { setPay(v); setErr(""); }} />
      {credit && (
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>Vence el (fecha límite de pago)
          <input type="date" aria-label="Fecha de vencimiento" value={due} min={f.date} onChange={(e) => { setDue(e.target.value); setErr(""); }} style={dateBox} />
        </label>
      )}
      <ChipField label={credit ? "Medio con que se pagará" : "Método de pago"} value={f.method} options={PAY_METHODS} onChange={(m) => patch({ method: m })} />
      <TextField label="Nota (opcional)" value={f.note} onChange={(v) => patch({ note: v })} />
      <div className="tnum" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 15 }}><span>Total de la compra</span><b style={{ fontSize: 20 }}>{money0(total)}</b></div>
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      <Actions items={[{ t: `Registrar compra · ${money0(total)}`, kind: "p", icon: "check", run: save }]} />
    </>
  );
}

function ExpenseDetail({ e }: { e: Expense }) {
  const canFix = useCanFixPayments();
  const [err, setErr] = useState("");
  const [paying, setPaying] = useState({ date: todayISO(), method: e.method });
  const fmtAt = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const kind: ExpenseKind = e.kind;
  return (
    <>
      <SheetSub sub={`${money0(e.amount)} · ${e.category}`} badge={e.voided ? "Anulado" : kind === "suministro" ? "Suministro" : "Servicio o tercero"} tone={e.voided ? N : kind === "suministro" ? G : W} />
      <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.5 }}>
        <span><b>Fecha de la compra:</b> {labelLong(e.date).replace(/^./, (c) => c.toUpperCase())}</span>
        <span><b>Proveedor:</b> {e.supplier}{e.ruc ? ` · RUC ${e.ruc}` : ""}</span>
        <span><b>Comprobante:</b> {e.docType}{e.docNo ? ` ${e.docNo}` : ""}</span>
        {e.due
          ? <span><b>Pago al proveedor:</b> {e.paidOn ? `pagada el ${fmtDate(e.paidOn)} con ${e.method}` : `por pagar · vence el ${fmtDate(e.due)}${e.due < todayISO() ? " (vencida)" : ""} · medio previsto: ${e.method}`}</span>
          : <span><b>Método de pago:</b> {e.method}</span>}
        {kind === "servicio" && <span><b>Descripción:</b> {e.concept}</span>}
        {e.note && <span><b>Nota:</b> {e.note}</span>}
        <span style={{ color: "var(--ink-500)" }}>Registrada el {fmtAt(e.at)}{e.by ? ` por ${e.by}` : ""}</span>
      </div>
      {e.lines && e.lines.length > 0 && (
        <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
          <b>Productos (entraron al inventario)</b>
          {e.lines.map((l, i) => <span key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, opacity: e.voided ? 0.55 : 1 }}><span>{l.name} · {l.qty} {l.u} × {money0(l.unitCost)}{l.isNew ? " (producto nuevo)" : ""}</span><b>{money0(lineTotal(l))}</b></span>)}
        </div>
      )}
      {canFix && isPayable(e) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
          <b style={{ fontSize: 14 }}>Registrar el pago al proveedor</b>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>Fecha del pago
            <input type="date" aria-label="Fecha del pago" value={paying.date} min={e.date} max={todayISO()} onChange={(x) => { setPaying((p) => ({ ...p, date: x.target.value || todayISO() })); setErr(""); }} style={dateBox} />
          </label>
          <ChipField label="Medio de pago" value={paying.method} options={PAY_METHODS} onChange={(m) => setPaying((p) => ({ ...p, method: m }))} />
          <Actions items={[{ t: `Marcar pagada · ${money0(e.amount)}`, kind: "p", icon: "check", run: () => { try { payExpense(e, paying); toast("Pago al proveedor registrado"); } catch (x) { setErr(x instanceof Error ? x.message : "No se pudo"); } } }]} />
        </div>
      )}
      {canFix && e.due && e.paidOn && !e.voided && <Actions items={[{ t: "Deshacer el pago (vuelve a por pagar)", icon: "rotate-ccw", run: () => { if (window.confirm("¿Deshacer el pago registrado? La compra vuelve a quedar por pagar.")) { unpayExpense(e); toast("La compra volvió a quedar por pagar"); } } }]} />}
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      {canFix
        ? <Actions items={[e.voided
          ? { t: "Restablecer compra", icon: "rotate-ccw", run: () => { try { restoreExpense(e); toast(`Compra restablecida${e.kind === "suministro" ? " · el stock volvió a subir" : ""}`); } catch (x) { setErr(x instanceof Error ? x.message : "No se pudo"); } } }
          : { t: "Anular compra", kind: "x", icon: "ban", run: () => { if (!window.confirm("¿Anular esta compra? Ya no contará en los reportes" + (e.kind === "suministro" ? " y el stock del inventario bajará lo que había subido." : "."))) return; voidExpense(e); toast("Compra anulada", () => restoreExpense(e)); } }]} />
        : <div style={{ fontSize: 12, color: "var(--ink-500)" }}>Solo un administrador puede anular una compra{isPayable(e) ? " o registrar su pago al proveedor" : ""}.</div>}
    </>
  );
}
