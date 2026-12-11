"use client";
import Link from "next/link";
import { useState } from "react";
import { isRemote } from "@/lib/backend/config";
import { useBilledCodes } from "@/lib/sunat/billed";
import { limaHM } from "@/lib/attention";
import { usePendingMarks } from "@/lib/backend/offline";
import { consumeCode } from "@/lib/discounts";
import { useBrand } from "@/lib/brand";
import { MONTHS_LONG, labelLong, labelShort, todayISO } from "@/lib/dates";
import { atOnDay, chargeToItem, deletePayment, paymentsInRange, setVoided, sumLive, totalsByMethod } from "@/lib/finance";
import { PaymentDate } from "@/components/intranet/PaymentFix";
import { useCanFixPayments } from "@/lib/payment-perms";
import { useToday } from "@/lib/hooks";
import { type FinItem, modStore, money0, saveMod, uid, useMod } from "@/lib/mod";
import { sendWhatsApp } from "@/lib/outbox";
import { patientOf, patientsStore } from "@/lib/patients";
import { openSessionReceipt } from "@/lib/receipts-open";
import EmitirSunat from "../EmitirSunat";
import { confirmarAnulacion } from "@/lib/sunat/void-guard";
import { apptCode, receiptGroup, sessionGroup } from "@/lib/receipts";
import { agendaStore } from "@/lib/agenda-store";
import { useDoctors } from "@/lib/doctors";
import { PAY_METHODS, type PayMethod, type Payment, paymentsStore } from "@/lib/payments";
import { itemBalance, planItems, plansStore, suggestedPayment } from "@/lib/clinical";
import { type ReceivableLine, limaDateOf, periodRange } from "@/lib/reports";
import { useReceivables } from "@/lib/receivables";
import { toast } from "@/lib/toast";
import { DiscountFields, DiscountSummary, useDiscount } from "./common";
import { Actions, ChipField, E, G, ListField, ModuleLayout, N, type Row, SheetSub, TextField, W } from "./kit";

type Sel = null | { mode: "new"; pid?: number; itemId?: string } | { id: string };
const FILTERS = ["Hoy", "Semana", "Mes", "Año", "Por cobrar"];
/** Vista de cobros sin boleta ni factura: solo los últimos 7 días, que es lo que SUNAT admite para emitir con fecha del cobro. */
const UNBILLED = 5;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const split = (c: string) => { const [a, ...r] = c.split(" · "); return { pac: a, con: r.join(" · ") || c }; };

/**
 * Finanzas: libro de ingresos. Todos los cobros (agenda, fichas, planes, cuotas) figuran aquí con su fecha, hora, comprobante,
 * paciente, concepto y método de pago, y son los mismos que usan los reportes. Las cuentas por cobrar viven en "Por cobrar".
 */
export function Finanzas() {
  const { data: d } = useMod();
  const rec = useReceivables();
  const [payments] = paymentsStore.useStore();
  const today = useToday();
  const [chip, setChip] = useState(2);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);

  const billed = useBilledCodes(chip === UNBILLED, sel);
  const cutoff = today ? new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10) : "";
  const range = !today ? null : chip === 0 ? { from: today, to: today } : chip === 4 ? null : chip === UNBILLED ? { from: cutoff, to: today } : periodRange(today, ([0, 0, 1, 2] as const)[chip] ?? 1);
  const inAll = chip === 4 ? [] : paymentsInRange(payments, range);
  // Sin comprobante: cobros vigentes cuya cita (o comprobante) no tiene boleta o factura vigente ante SUNAT.
  const inPeriod = chip !== UNBILLED ? inAll : billed === null ? [] : inAll.filter((p) => !p.voided && !billed.has(p.apptId ? apptCode(p.apptId) : p.no));
  const legacy = chip === 3 ? d.fin.filter((f) => f.st === "pagado" && !f.payId) : [];
  const match = (t: string) => !q.trim() || t.toLowerCase().includes(q.trim().toLowerCase());

  // Un solo registro por comprobante (cita o sesión): sus tratamientos se agrupan en la misma fila.
  const byNo = new Map<string, Payment[]>();
  for (const p of inPeriod) byNo.set(p.no, [...(byNo.get(p.no) ?? []), p]);
  const receipts = [...byNo.values()].filter((l) => match(l.map((p) => `${p.patient} ${p.concept} ${p.no} ${p.method} ${p.apptId ? apptCode(p.apptId) : ""}`).join(" ")));
  const mark = usePendingMarks();
  const payRows: Row[] = receipts.map((l) => {
    const f = l[0], live = l.filter((p) => !p.voided), allVoid = live.length === 0, total = sumLive(l);
    const concepts = [...new Set(l.map((p) => p.concept))];
    return {
      id: `p:${f.id}`, t: `${f.patient} · ${concepts.length > 2 ? `${concepts.slice(0, 2).join(", ")} +${concepts.length - 2}` : concepts.join(", ")}`, badge: allVoid ? "Anulado" : money0(total), tone: allVoid ? N : G,
      sub: `${l.some((p) => mark("payments", p.id) === "failed") ? "⚠ No se pudo enviar · " : l.some((p) => mark("payments", p.id)) ? "⏳ Pendiente de enviar · " : ""}${labelShort(limaDateOf(f.at))} · ${limaHM(f.at)} · ${f.no}${f.apptId ? ` · ${apptCode(f.apptId)}` : ""} · ${[...new Set(l.map((p) => p.method))].join(" + ")}${l.length > 1 ? ` · ${l.length} tratamientos` : ""}${allVoid ? ` · ${money0(l.reduce((n, p) => n + p.amount, 0))}` : ""}`,
    };
  });
  const owedRows: Row[] = chip !== 4 || !rec ? [] : rec.lines.filter((l) => match(`${l.name} ${l.dni} ${l.item.name}`)).map((l) => ({
    id: `r:${l.pid}:${l.item.id}`, t: `${l.name} · ${l.item.name}`, badge: money0(l.saldo), tone: l.days > 90 ? E : W,
    sub: `Pagado ${money0(l.item.paid ?? 0)} de ${money0(l.item.price)} · sesión ${l.item.done} de ${l.item.total} · ${l.days} ${l.days === 1 ? "día" : "días"} ${l.last ? "desde el último pago" : "desde el alta"}`,
  }));
  const finRows: Row[] = (chip === 4 ? (rec?.legacy ?? []) : legacy)
    .filter((f) => (chip === 4 ? f.st !== "pagado" : true))
    .filter((f) => match(f.c))
    .map((f) => ({
      id: `f:${f.id}`, t: f.c, badge: money0(f.a), tone: f.st === "pagado" ? G : f.st === "vencido" ? E : f.st === "anulado" ? N : W,
      sub: f.st === "pagado" ? `Cobro anterior · ${f.m}` : `${f.st === "vencido" ? "Vencido" : f.st === "anulado" ? "Anulado" : "Pendiente"}${f.at ? ` · desde ${labelShort(limaDateOf(f.at))}` : ""}`,
    }));
  const rows = [...(chip === 4 ? owedRows : payRows), ...finRows];

  const collected = sumLive(inPeriod) + legacy.reduce((a, f) => a + f.a, 0);
  const methods = totalsByMethod(inPeriod).filter(([, v]) => v > 0);
  const disc = d.fin.reduce((a, f) => a + (f.disc?.amt ?? 0), 0);
  const label = !today ? "" : chip === 0 ? labelLong(today).replace(/^./, (c) => c.toUpperCase()) : chip === 1 ? `${labelShort(range!.from)} al ${labelShort(range!.to)}` : chip === 2 ? `${MONTHS_LONG[Number(today.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} ${today.slice(0, 4)}` : chip === 3 ? `Año ${today.slice(0, 4)}` : chip === UNBILLED ? "Sin boleta ni factura · últimos 7 días" : "Cuentas por cobrar";
  const curPay = sel && "id" in sel && sel.id.startsWith("p:") ? payments.find((p) => `p:${p.id}` === sel.id) : undefined;
  const curOwed = sel && "id" in sel && sel.id.startsWith("r:") ? rec?.lines.find((l) => `r:${l.pid}:${l.item.id}` === sel.id) : undefined;
  const curFin = sel && "id" in sel && sel.id.startsWith("f:") ? d.fin.find((f) => `f:${f.id}` === sel.id) : undefined;

  return (
    <ModuleLayout title="Finanzas" sub={`${label}${chip === 4 ? "" : ` · ${new Set(inPeriod.filter((p) => !p.voided).map((p) => p.no)).size} comprobantes${methods.length ? ` · ${methods.map(([m, v]) => `${m} ${money0(v)}`).join(" · ")}` : ""}`}${disc ? ` · descuentos ${money0(disc)}` : ""}`}
      kpis={[{ l: chip === 4 ? "Cobrado este mes" : "Cobrado en el periodo", v: money0(chip === 4 && today ? sumLive(paymentsInRange(payments, periodRange(today, 1))) : collected) }, { l: "Por cobrar", v: money0(rec?.total ?? 0), c: "var(--warning-fg)" }]}
      chips={isRemote ? [...FILTERS, "Sin comprobante"] : FILTERS} chip={chip} onChip={setChip} query={q} onQuery={setQ} cta="Registrar cobro" onCta={() => setSel({ mode: "new" })} rows={rows}
      emptyHint={chip === UNBILLED ? (billed === null ? "Consultando los comprobantes emitidos…" : "Todos los cobros de los últimos 7 días tienen su boleta o factura.") : chip === 4 ? "No hay cuentas por cobrar: todos los tratamientos están al día." : "Aún no hay cobros en este periodo. Los cobros de la agenda, las fichas y los planes aparecen aquí con su fecha."}
      onOpen={(id) => setSel({ id })} onClose={() => setSel(null)} panelTitle={sel && "mode" in sel ? "Registrar cobro" : curOwed ? `${curOwed.name} · ${curOwed.item.name}` : curPay ? `${curPay.patient} · Comprobante ${curPay.no}` : (curFin?.c ?? "")}
      panel={sel && "mode" in sel ? <NewCharge key={`${sel.pid ?? ""}:${sel.itemId ?? ""}`} initial={sel.pid !== undefined ? { pid: sel.pid, itemId: sel.itemId } : undefined} onDone={() => setSel(null)} /> : curOwed ? <OwedDetail l={curOwed} onCharge={() => setSel({ mode: "new", pid: curOwed.pid, itemId: curOwed.item.id })} /> : curPay ? <PaymentDetail key={curPay.no + payments.filter((x) => x.no === curPay.no).map((x) => x.voided ? 1 : 0).join("")} p={curPay} onDone={() => setSel(null)} /> : curFin ? <Charge key={curFin.id + curFin.st} rec={curFin} onDone={() => setSel(null)} /> : null} />
  );
}

/** Detalle de un tratamiento con saldo: cuánto falta, hace cuánto no se paga y acceso directo a cobrar o a la ficha. */
function OwedDetail({ l, onCharge }: { l: ReceivableLine; onCharge: () => void }) {
  const it = l.item;
  return (
    <>
      <SheetSub sub={`Debe ${money0(l.saldo)} de ${money0(it.price)}`} badge={l.days > 90 ? `${l.days} días sin pagar` : `${l.days} ${l.days === 1 ? "día" : "días"}`} tone={l.days > 90 ? E : W} />
      <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.5 }}>
        <span><b>Paciente:</b> {l.name}{l.dni ? ` · DNI ${l.dni}` : ""}</span>
        {l.phone && <span><b>Celular:</b> {l.phone}</span>}
        <span><b>Tratamiento:</b> {it.name}</span>
        <span><b>Sesiones:</b> {it.done} de {it.total}</span>
        <span><b>Precio:</b> {money0(it.price)} · <b>Pagado:</b> {money0(it.paid ?? 0)} · <b>Saldo:</b> {money0(l.saldo)}</span>
        <span><b>{l.last ? "Último pago" : "Alta del tratamiento"}:</b> {l.ref ? labelShort(l.ref) : "sin fecha"}</span>
      </div>
      <Actions items={[{ t: "Registrar cobro de este tratamiento", kind: "p", icon: "banknote", run: onCharge }]} />
      <Link href={`/intranet/pacientes?id=${l.pid}`} style={{ minHeight: 46, display: "flex", alignItems: "center", padding: "0 16px", borderRadius: 12, fontWeight: 700, boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--ink-900)" }}>Ver ficha del paciente</Link>
    </>
  );
}

/** Detalle de un comprobante (una cita o sesión): todos sus tratamientos con fecha, método y total; verlo, enviarlo o anularlo. */
function PaymentDetail({ p, onDone }: { p: Payment; onDone: () => void }) {
  const brand = useBrand();
  const [patients] = patientsStore.useStore();
  const patient = patientOf(patients, { p: p.patient });
  const when = `${labelLong(limaDateOf(p.at)).replace(/^./, (c) => c.toUpperCase())} · ${limaHM(p.at)}`;
  const canFix = useCanFixPayments();
  const [confirmDel, setConfirmDel] = useState(false);
  const [all] = paymentsStore.useStore();
  const lines = all.filter((x) => x.no === p.no);
  const live = lines.filter((x) => !x.voided);
  const total = sumLive(lines);
  const methods = [...new Set(live.map((x) => x.method))].join(" + ");
  const [{ appts }] = agendaStore.useStore();
  const doctors = useDoctors();
  // El mismo comprobante que en la ficha del paciente: por cita, o por número si el cobro no tiene cita.
  const group = p.apptId ? sessionGroup(p.apptId, all, appts) : receiptGroup(p.no, all);
  const doc = group.appt ? doctors.find((d) => d.id === group.appt!.doc)?.full : undefined;
  function receipt() {
    if (!openSessionReceipt(group, { clinic: brand.name, doctor: doc })) toast("Permite ventanas emergentes para ver el comprobante");
  }
  const voidAll = (v: boolean) => (v ? live : lines.filter((x) => x.voided)).forEach((x) => setVoided(x, v));
  return (
    <>
      <SheetSub sub={`${money0(total)}${methods ? ` · ${methods}` : ""}`} badge={live.length === 0 ? "Anulado" : "Cobrado"} tone={live.length === 0 ? N : G} />
      <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.5 }}>
        <span><b>Fecha y hora:</b> {when}</span>
        <span><b>Comprobante:</b> {p.no}</span>
        <span><b>Paciente:</b> {p.patient}</span>
        {p.apptId && <span><b>Código de cita:</b> {apptCode(p.apptId)}</span>}
        {p.date && <span><b>Referencia:</b> {p.date}</span>}
        <span><b>{lines.length > 1 ? "Tratamientos" : "Concepto"}:</b></span>
        {lines.map((x) => (
          <span key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, opacity: x.voided ? 0.55 : 1, textDecoration: x.voided ? "line-through" : undefined }}>
            <span>{x.concept}{x.voided ? " (anulado)" : ""}</span><b>{money0(x.amount)}</b>
          </span>
        ))}
      </div>
      <EmitirSunat group={group} defaultName={p.patient} />
      <Actions items={[
        { t: group ? `Ver comprobante de la cita · ${money0(group.total)}` : "Ver comprobante", kind: "p", icon: "file-text", run: receipt },
        { t: "Enviar por WhatsApp", icon: "send", run: () => { const ok = sendWhatsApp({ kind: "comprobante", patient: p.patient, text: `Comprobante ${p.no}: ${live.map((x) => x.concept).join(", ")} · ${money0(total)}` }); onDone(); toast(ok ? "Chat de WhatsApp abierto con el comprobante" : "Sin celular en la ficha: quedó en Mensajes → Cola de envíos"); } },
        ...(!canFix ? [] : [
          live.length === 0
            ? { t: "Restablecer comprobante", icon: "rotate-ccw" as const, run: () => { voidAll(false); toast("Comprobante restablecido"); onDone(); } }
          : { t: lines.length > 1 ? "Anular comprobante" : "Anular cobro", kind: "x" as const, icon: "ban" as const, run: () => { void confirmarAnulacion(group.code).then((ok) => { if (!ok) return; voidAll(true); toast("Comprobante anulado · ya no cuenta en finanzas ni en reportes", () => lines.forEach((x) => setVoided(x, false))); onDone(); }); } },
          { t: "Eliminar definitivamente", kind: "x" as const, icon: "trash-2" as const, run: () => setConfirmDel(true) },
        ]),
      ]} />
      {confirmDel && canFix && (
        <>
          <SheetSub sub={`Se eliminarán para siempre ${lines.length === 1 ? "el cobro" : `los ${lines.length} cobros`} del comprobante ${p.no} (${money0(lines.reduce((n, x) => n + x.amount, 0))}). No se puede deshacer; solo quedará el registro en el historial.${lines.some((x) => x.itemId && !x.voided) ? " Los tratamientos del plan recuperan ese saldo." : ""}`} badge="Confirmar" tone={E} />
          <Actions items={[
            { t: "Sí, eliminar para siempre", kind: "x", icon: "trash-2", run: () => { void confirmarAnulacion(group.code).then((ok) => { if (!ok) return; lines.forEach(deletePayment); toast("Comprobante eliminado definitivamente"); onDone(); }); } },
            { t: "No, conservar", icon: "x", run: () => setConfirmDel(false) },
          ]} />
        </>
      )}
      <PaymentDate ps={lines} onDone={onDone} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {patient && <Link href={`/intranet/pacientes?id=${patient.id}`} style={{ minHeight: 46, display: "flex", alignItems: "center", padding: "0 16px", borderRadius: 12, fontWeight: 700, boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--ink-900)" }}>Ver ficha del paciente</Link>}
        <Link href="/intranet/modulos/reportes" style={{ minHeight: 46, display: "flex", alignItems: "center", padding: "0 16px", borderRadius: 12, fontWeight: 700, boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--ink-900)" }}>Ver reportes de ingresos</Link>
      </div>
    </>
  );
}

function NewCharge({ onDone, initial }: { onDone: () => void; initial?: { pid: number; itemId?: string } }) {
  const { data: d } = useMod();
  const [patients] = patientsStore.useStore();
  const [plans] = plansStore.useStore();
  const [pac, setPac] = useState<string[]>(initial ? [String(initial.pid)] : []);
  const [trat, setTrat] = useState<string[]>(initial?.itemId ? [initial.itemId] : []);
  const [f, setF] = useState(() => {
    const it = initial?.itemId ? planItems(plansStore.get()[initial.pid]).find((x) => x.id === initial.itemId) : undefined;
    return { a: it ? String(suggestedPayment(it) || "") : "", m: "Efectivo" as PayMethod, st: "Cobrado" as "Cobrado" | "Pendiente", day: todayISO() };
  });
  const patient = patients.find((x) => String(x.id) === pac[0]);
  const items = patient ? planItems(plans[patient.id]) : [];
  const item = items.find((x) => x.id === trat[0]);
  const base = Number(f.a) || 0;
  const dc = useDiscount(base, d.desc);
  const r = dc.result;
  const pickPatient = (v: string[]) => { setPac(v); setTrat([]); setF((x) => ({ ...x, a: "" })); };
  const pickItem = (v: string[]) => { setTrat(v); const it = items.find((x) => x.id === v[0]); setF((x) => ({ ...x, a: it ? String(suggestedPayment(it) || "") : "" })); };
  function save() {
    if (!patient) return toast("Elige al paciente");
    if (!item) return toast("Elige el tratamiento al que corresponde el cobro");
    if (!(base > 0)) return toast("Indica el monto");
    if (f.day > todayISO() || !/^\d{4}-\d{2}-\d{2}$/.test(f.day)) return toast("La fecha del cobro no puede ser futura");
    if (base > itemBalance(item) + 0.005) return toast(`El monto supera el saldo del tratamiento (${money0(itemBalance(item))})`);
    if (r.err) return toast(r.err);
    if (r.t && !(r.total > 0)) return toast("El descuento cubre todo el monto: el cobro debe ser mayor a S/ 0");
    const prev = modStore.get();
    if (f.st === "Cobrado") {
      chargeToItem({ patientId: patient.id, patient: patient.name, itemId: item.id, concept: item.name, amount: base, method: f.m, date: "", ...(f.day !== todayISO() ? { at: atOnDay(new Date().toISOString(), f.day) } : {}), disc: r.t ? r : undefined });
      if (r.t) saveMod({ ...prev, desc: consumeCode(prev.desc, r) });
      toast("Cobro registrado · figura en Finanzas, en el plan del paciente y en Reportes" + (r.t ? ` · descuento ${r.label}` : ""));
    } else {
      const rec: FinItem = { id: uid(), c: `${patient.name} · ${item.name}`, pac: patient.name, con: item.name, m: "", a: r.total, st: "pendiente", at: new Date().toISOString(), itemId: item.id, patientId: patient.id, ...(r.t ? { base, disc: { t: r.t, label: r.label, amt: r.amt } } : {}) };
      saveMod({ ...prev, fin: [rec, ...prev.fin], desc: consumeCode(prev.desc, r) }, "Pendiente registrado" + (r.t ? ` · descuento ${r.label}` : ""), prev);
    }
    onDone();
  }
  return (
    <>
      <SheetSub sub="Todo cobro va enlazado a un tratamiento del plan del paciente, así su perfil y Finanzas siempre muestran el mismo monto." />
      <ListField label="Paciente (busca por DNI o nombre)" value={pac} onChange={pickPatient} minChars={3} maxShown={6} hint="Escribe al menos 3 dígitos del DNI o parte del nombre"
        items={patients.map((p) => ({ v: String(p.id), t: p.name, r: `DNI ${p.dni}` }))} />
      {patient && items.length === 0 && <SheetSub sub={`${patient.name} aún no tiene tratamientos. Créalo primero en Planes de tratamiento («Nuevo plan») o en su ficha, y luego registra el cobro.`} badge="Sin tratamiento" tone={E} />}
      {patient && items.length > 0 && (
        <ListField label="Tratamiento" value={trat} onChange={pickItem} items={items.map((x) => ({ v: x.id, t: x.name, r: `saldo ${money0(itemBalance(x))}` }))} />
      )}
      {item && (
        <>
          <TextField label="Monto antes de descuento (S/)" value={f.a} num onChange={(a) => setF({ ...f, a })} />
          {itemBalance(item) > 0 && <button type="button" onClick={() => setF({ ...f, a: String(itemBalance(item)) })} style={{ alignSelf: "flex-start", cursor: "pointer", border: 0, background: "transparent", padding: "4px 0", fontFamily: "inherit", fontSize: 14, fontWeight: 700, color: "var(--brand-700)", textDecoration: "underline" }}>Cancelar saldo total · {money0(itemBalance(item))}</button>}
          <DiscountFields input={dc.input} set={dc.set} desc={d.desc} />
          <ChipField label="Método de pago" value={f.m} options={PAY_METHODS} onChange={(m) => setF({ ...f, m })} />
          {f.st === "Cobrado" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>Fecha del cobro (si es un pago retroactivo, elige el día en que se recibió)
              <input type="date" value={f.day} max={todayISO()} onChange={(e) => setF({ ...f, day: e.target.value || todayISO() })} aria-label="Fecha del cobro" style={{ height: 48, borderRadius: 12, border: "1px solid var(--line)", padding: "0 14px", fontSize: 16, background: "var(--surface)", color: "inherit", fontFamily: "inherit" }} />
            </label>
          )}
          <ChipField label="Estado" value={f.st} options={["Cobrado", "Pendiente"] as const} onChange={(st) => setF({ ...f, st })} />
          <DiscountSummary base={base} total={r.total} amt={r.amt} label={r.label} err={r.err} />
          <Actions items={[{ t: `Registrar · ${money0(r.total)}`, kind: "p", icon: "check", run: save }]} />
        </>
      )}
    </>
  );
}

function Charge({ rec, onDone }: { rec: FinItem; onDone: () => void }) {
  const { data: d } = useMod();
  const brand = useBrand();
  const [m, setM] = useState<PayMethod>("Efectivo");
  const base0 = rec.base ?? rec.a;
  const dc = useDiscount(base0, d.desc);
  const r = dc.result;
  const linked = rec.itemId !== undefined && rec.patientId !== undefined;
  const patch = (p: Partial<FinItem>, msg: string, desc?: typeof d.desc) => {
    const prev = modStore.get();
    saveMod({ ...prev, desc: desc ?? prev.desc, fin: prev.fin.map((x) => (x.id === rec.id ? { ...x, ...p } : x)) }, msg, prev);
    onDone();
  };
  const tone = rec.st === "pagado" ? G : rec.st === "vencido" ? E : rec.st === "anulado" ? N : W;
  const label = rec.st === "pagado" ? `Cobrado · ${rec.m}` : rec.st === "vencido" ? "Vencido" : rec.st === "anulado" ? "Anulado" : "Pendiente";

  function receipt() {
    const w = window.open("", "_blank");
    if (!w) return toast("Permite ventanas emergentes para ver el comprobante");
    w.document.write(`<title>Comprobante</title><body style="font-family:sans-serif;padding:24px"><h2>${esc(brand.name)}</h2><p>${esc(rec.c)}</p><p><b>${money0(rec.a)}</b> · ${esc(rec.m)}</p>${rec.disc ? `<p>Subtotal ${money0(rec.base ?? rec.a)} · Descuento ${esc(rec.disc.label)} −${money0(rec.disc.amt)}</p>` : ""}<p>Gracias por su pago.</p></body>`);
    w.document.close();
  }

  return (
    <>
      <SheetSub sub={`${money0(rec.a)}${rec.m ? ` · ${rec.m}` : ""}`} badge={label} tone={tone} />
      {(rec.st === "pendiente" || rec.st === "vencido") && (
        <>
          {!linked && <SheetSub sub="Este pendiente no está enlazado a un tratamiento, así que no se puede cobrar. Anúlalo y créalo de nuevo eligiendo el tratamiento del paciente." badge="Sin tratamiento" tone={E} />}
          <DiscountFields input={dc.input} set={dc.set} desc={d.desc} />
          <ChipField label="Método de pago" value={m} options={PAY_METHODS} onChange={setM} />
          <DiscountSummary base={base0} total={r.total} amt={r.amt} label={r.label} err={r.err} />
          <Actions items={[
            ...(linked ? [{ t: `Registrar pago · ${money0(r.total)}`, kind: "p" as const, icon: "banknote" as const, run: () => (r.err ? toast(r.err) : (() => { const sp = split(rec.c); const pay = chargeToItem({ patientId: rec.patientId as number, patient: rec.pac ?? sp.pac, itemId: rec.itemId as string, concept: rec.con ?? sp.con, amount: base0, method: m, date: "", disc: r.t ? r : undefined }); patch({ st: "pagado", m, a: r.total, payId: pay.id, ...(r.t ? { base: base0, disc: { t: r.t, label: r.label, amt: r.amt } } : {}) }, "Pago registrado · figura en Finanzas, en el plan del paciente y en Reportes" + (r.t ? ` · descuento ${r.label}` : ""), consumeCode(d.desc, r)); })()) }] : []),
            { t: "Recordar por WhatsApp", icon: "message-circle", run: () => { const ok = sendWhatsApp({ kind: "cobranza", patient: rec.pac ?? split(rec.c).pac, text: `Recordatorio de pago: ${rec.c} · ${money0(rec.a)}` }); onDone(); toast(ok ? "Chat de WhatsApp abierto con el recordatorio" : "Sin celular en la ficha: quedó en Mensajes → Cola de envíos"); } },
            { t: "Anular", kind: "x", icon: "ban", run: () => patch({ st: "anulado" }, "Registro anulado") },
          ]} />
        </>
      )}
      {rec.st === "pagado" && (
        <Actions items={[
          { t: "Ver comprobante", kind: "p", icon: "file-text", run: receipt },
          { t: "Enviar por WhatsApp", icon: "send", run: () => { const ok = sendWhatsApp({ kind: "comprobante", patient: rec.pac ?? split(rec.c).pac, text: `Comprobante: ${rec.c} · ${money0(rec.a)}` }); onDone(); toast(ok ? "Chat de WhatsApp abierto con el comprobante" : "Sin celular en la ficha: quedó en Mensajes → Cola de envíos"); } },
          { t: "Anular cobro", kind: "x", icon: "ban", run: () => patch({ st: "anulado" }, "Cobro anulado") },
        ]} />
      )}
      {rec.st === "anulado" && <Actions items={[{ t: "Reactivar como pendiente", kind: "p", icon: "rotate-ccw", run: () => patch({ st: "pendiente" }, "Reactivado") }]} />}
    </>
  );
}
