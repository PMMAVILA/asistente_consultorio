"use client";
import { hasRole } from "@/lib/roles";
import { DOC_TYPES, type DocType, docTypeOf, normalizeDoc } from "@/lib/doc-types";
import ItemPayments from "../ItemPayments";
import EmitirSunat from "../EmitirSunat";
import PaymentFix from "../PaymentFix";
import { useCanFixPayments } from "@/lib/payment-perms";
import Icon, { type IconName } from "@/components/ui/Icon";
import { STATUS_LABEL, hm } from "@/lib/agenda";
import { agendaStore } from "@/lib/agenda-store";
import { useDoctors } from "@/lib/doctors";
import { modStore, useMod } from "@/lib/mod";
import PendingTag from "@/components/intranet/PendingTag";
import { type ClinicalNote, type PatientFile, type PlanItem, type TreatmentPlan, advance, anamnesisStore, filesStore, initialDue, itemBalance, notesStore, planItems, planPaid, plansStore, removeItem, sessionPrice, unadvance, deleteNote, updateNote } from "@/lib/clinical";
import { newId } from "@/lib/ids";
import { isISODate, labelDate, labelShort, todayISO } from "@/lib/dates";
import { type Patient, patchPatient, samePatientName } from "@/lib/patients";
import { type Payment, money, paymentsStore } from "@/lib/payments";
import { useBrand } from "@/lib/brand";
import { type HistoryRow, historyRows, historyTotal } from "@/lib/clinical-history";
import { docLine, guardianLine } from "@/lib/age";
import { consentFileName, isConsentFile } from "@/lib/consent";
import { openHistory } from "@/lib/clinical-history-open";
import { useMediaQuery } from "@/lib/media-query";
import { currentUser, sessionStore } from "@/lib/session";
import { btnOutline, btnPrimary, fieldStyle } from "@/components/ui/kit";
import HistoriaForm from "./HistoriaForm";
import FileViewer, { downloadPatientFile } from "./FileViewer";
import { isRemote } from "@/lib/backend/config";
import { compressImage, hasContent, kindOf, removeFileBlob, saveFileBlob, sizeLabel } from "@/lib/patient-files";
import { apptCode, receiptGroup, sessionGroup } from "@/lib/receipts";
import { openSessionReceipt } from "@/lib/receipts-open";
import { toast } from "@/lib/toast";
import { useState } from "react";
import { composeProcedure, isEmptyDraft, recordSession, sessionDraftStore, setGeneralNote, setItemNote, unrecordSession } from "@/lib/session-draft";
import Link from "next/link";
import s from "./pac.module.css";

const payLabel = (d: string) => (isISODate(d) ? labelDate(d) : d);
const primaryBtn: React.CSSProperties = { cursor: "pointer", padding: "12px 16px", borderRadius: 12, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, fontSize: 14, border: 0, fontFamily: "inherit" };
const outlineBtn: React.CSSProperties = { cursor: "pointer", padding: "12px 16px", borderRadius: 12, boxShadow: "inset 0 0 0 1.5px var(--brand-200)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, background: "transparent", border: 0, fontFamily: "inherit" };

// ───────────── Historia clínica evolutiva (como el cuaderno) ─────────────
const HCOLS = "84px 1fr 170px 92px";

function EditEntry({ n, pid, onDone }: { n: ClinicalNote; pid: number; onDone: () => void }) {
  const doctors = useDoctors();
  const [text, setText] = useState(n.t);
  const [date, setDate] = useState(n.date);
  const [doc, setDoc] = useState(n.doc ?? "");
  const [aporte, setAporte] = useState(n.aporte !== undefined ? String(n.aporte) : "");
  const ap = aporte.trim() === "" ? undefined : parseFloat(aporte.replace(",", "."));
  const ok = text.trim().length >= 3 && !!date && !(ap !== undefined && !(ap >= 0));
  const inp = { ...fieldStyle, height: 42, fontSize: 14 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 8 }}>
        <input type="date" aria-label="Fecha" value={date} onChange={(e) => setDate(e.target.value)} style={inp} />
        <select aria-label="Odontólogo" value={doc} onChange={(e) => setDoc(e.target.value)} style={inp}>
          <option value="">— Odontólogo —</option>
          {doc && !doctors.some((d) => d.full === doc) && <option value={doc}>{doc}</option>}
          {doctors.map((d) => <option key={d.id} value={d.full}>{d.full}</option>)}
        </select>
        <input aria-label="Aporte anotado a mano (S/)" value={aporte} inputMode="decimal" className="tnum" onChange={(e) => setAporte(e.target.value)} placeholder="Aporte a mano (S/)" style={inp} />
      </div>
      <textarea aria-label="Procedimiento" value={text} onChange={(e) => setText(e.target.value)} rows={4} style={{ ...fieldStyle, height: "auto", minHeight: 90, padding: "10px 14px", fontSize: 14, resize: "vertical", fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onDone} style={btnOutline}>Cancelar</button>
        <button type="button" disabled={!ok} onClick={() => { updateNote(pid, n.id, { t: text.trim(), date, doc: doc || undefined, aporte: ap }); toast("Registro corregido"); onDone(); }} style={btnPrimary(ok)}>Guardar corrección</button>
      </div>
    </div>
  );
}

/** De dónde sale el aporte de una sesión: los cobros que lo componen, o el monto anotado a mano. */
function AporteDetalle({ r }: { r: HistoryRow }) {
  const n = r.note;
  const origen = n.apptId !== undefined ? `la cita ${apptCode(n.apptId)}` : "ese día";
  const box: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, padding: "10px 12px", borderRadius: 10, background: "var(--brand-50)", fontSize: 13, lineHeight: 1.5 };
  if (r.src === "manual") {
    return (
      <div style={box}>
        <b>Anotado a mano: {money(r.aporte)}</b>
        <span>Es un monto escrito por una persona (por ejemplo, de una sesión del cuaderno anterior al sistema); no es un cobro, así que no aparece en Finanzas.</span>
        {r.cobrado > 0 && <span style={{ color: "var(--warning-fg)", fontWeight: 600 }}>Ojo: en el sistema hay {money(r.cobrado)} cobrados en {origen}; no se suman en esta fila.</span>}
      </div>
    );
  }
  if (r.pagos.length === 0) {
    return <div style={box}><b>Sin cobros en esta sesión.</b><span>Si hubo un pago, regístralo en el plan o en la agenda eligiendo esta cita, y el aporte se actualiza solo.</span></div>;
  }
  return (
    <div style={box}>
      <b>{r.pagos.length === 1 ? "1 cobro" : `${r.pagos.length} cobros`} de {origen}{n.apptId === undefined ? " (sin cita)" : ""}</b>
      {r.pagos.map((x) => <span key={x.id} className="tnum" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>{x.no} · {x.concept} · {x.method}</span><b>{money(x.amount)}</b></span>)}
      <span className="tnum" style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--line)", paddingTop: 4 }}><span>Aporte de la sesión</span><b>{money(r.aporte)}</b></span>
    </div>
  );
}

export function TabHistoria({ p, autoFocus }: { p: Patient; autoFocus?: boolean }) {
  const [notes] = notesStore.useStore();
  const [payments] = paymentsStore.useStore();
  const [{ appts }] = agendaStore.useStore();
  const doctors = useDoctors();
  const brand = useBrand();
  const { data: mod } = useMod();
  const [session] = sessionStore.useStore();
  const me = currentUser(session, mod);
  const wide = useMediaQuery("(min-width: 760px)");
  const [adding, setAdding] = useState(!!autoFocus);
  const [editing, setEditing] = useState<number | null>(null);
  const [delId, setDelId] = useState<number | null>(null);
  const [det, setDet] = useState<number | null>(null);

  const mine = appts.filter((a) => samePatientName(a.p, p.name));
  const next = mine.filter((a) => !["atendida", "cancelada", "no-show"].includes(a.st)).sort((x, y) => x.date.localeCompare(y.date) || x.slot - y.slot);
  const done = mine.filter((a) => a.st === "atendida");
  const pays = payments.filter((x) => samePatientName(x.patient, p.name));
  const rows = historyRows(notes[p.id] ?? [], pays);
  const total = historyTotal(rows);
  const canEdit = (n: ClinicalNote) => hasRole(me, "Administrador") || (!!n.author && n.author === me?.id);
  type Item = { ord: string; icon: IconName; t: string; d: string };
  const movements: Item[] = [
    ...pays.map((x): Item => ({ ord: (isISODate(x.date) ? x.date : x.at.slice(0, 10)) + String(x.id).padStart(16, "0"), icon: "banknote", t: `Pago registrado · ${money(x.amount)} (${x.method})${x.voided ? " · anulado" : ""}`, d: payLabel(x.date) })),
    ...done.map((a): Item => ({ ord: a.date + "0".repeat(16), icon: "stethoscope", t: `${a.s} · atendida${doctors.find((d) => d.id === a.doc) ? " · " + doctors.find((d) => d.id === a.doc)!.full : ""}`, d: labelShort(a.date) })),
  ].sort((a, b) => b.ord.localeCompare(a.ord));
  const head: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--ink-500)" };
  const small = { ...btnOutline, minHeight: 34, padding: "0 12px", fontSize: 13 } as const;

  const actions = (n: ClinicalNote) => !canEdit(n) ? null : delId === n.id ? (
    <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
      <b style={{ color: "var(--error-fg)" }}>¿Eliminar este registro? Quedará solo en el historial de cambios.</b>
      <button type="button" onClick={() => setDelId(null)} style={small}>No</button>
      <button type="button" onClick={() => { deleteNote(p.id, n.id); setDelId(null); toast("Registro eliminado"); }} style={{ ...small, background: "var(--error-fg)", color: "#fff", boxShadow: "none" }}>Sí, eliminar</button>
    </span>
  ) : (
    <span style={{ display: "inline-flex", gap: 8 }}>
      <button type="button" onClick={() => setEditing(n.id)} style={small}>Corregir</button>
      <button type="button" onClick={() => setDelId(n.id)} style={{ ...small, color: "var(--error-fg)" }}>Eliminar</button>
    </span>
  );

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <b style={{ fontSize: 17 }}>Historia clínica</b>
          <div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{rows.length} {rows.length === 1 ? "sesión registrada" : "sesiones registradas"} · aportes {money(total)}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => { if (!openHistory({ clinic: brand.name, patient: { name: p.name, dni: p.dni, doc: p.dni ? docLine(p) : "", guardian: guardianLine(anamnesisStore.get()[p.id]?.v, todayISO()) }, rows })) toast("Permite ventanas emergentes para imprimir la historia"); }} style={outlineBtn}>Imprimir</button>
          <button type="button" onClick={() => setAdding(!adding)} style={primaryBtn}>{adding ? "Cerrar" : "+ Registrar procedimiento"}</button>
        </div>
      </div>
      {adding && (
        <div style={{ padding: 14, borderRadius: 14, boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
          <HistoriaForm p={p} autoFocus={autoFocus} onDone={() => setAdding(false)} />
        </div>
      )}
      {rows.length > 0 && wide && (
        <div style={{ display: "grid", gridTemplateColumns: HCOLS, gap: 12, padding: "8px 12px", borderBottom: "2px solid var(--line)", ...head }}>
          <span>Fecha</span><span>Procedimiento</span><span>Odontólogo</span><span style={{ textAlign: "right" }}>Aportes</span>
        </div>
      )}
      {rows.map((row) => { const n = row.note, aporte = row.aporte; return editing === n.id ? <EditEntry key={n.id} n={n} pid={p.id} onDone={() => setEditing(null)} /> : (
        <div key={n.id} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px", borderBottom: "1px solid var(--line)" }}>
          <div style={wide ? { display: "grid", gridTemplateColumns: HCOLS, gap: 12, alignItems: "start" } : { display: "flex", flexDirection: "column", gap: 6 }}>
            <b className="tnum" style={{ fontSize: 13 }}>{labelDate(n.date)}</b>
            <span style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{n.t}<PendingTag store="notes" id={n.id} />{n.edited && <span style={{ display: "block", fontSize: 11, color: "var(--ink-500)" }}>corregido el {labelDate(n.edited.slice(0, 10))}</span>}</span>
            <span style={{ fontSize: 13, color: n.doc ? "var(--ink-900)" : "var(--ink-500)" }}>{wide ? "" : "Odontólogo: "}{n.doc ?? "—"}</span>
            <span style={{ textAlign: wide ? "right" : "left" }}>
              <b className="tnum" style={{ fontSize: 14 }}>{wide ? "" : "Aportes: "}{aporte > 0 ? money(aporte) : "—"}</b>
              {row.src === "manual" && <span style={{ display: "block", fontSize: 11, color: "var(--warning-fg)", fontWeight: 700 }}>(anotado)</span>}
              <button type="button" onClick={() => setDet(det === n.id ? null : n.id)} aria-expanded={det === n.id} style={{ cursor: "pointer", display: "block", marginLeft: wide ? "auto" : 0, minHeight: 28, padding: 0, background: "transparent", border: 0, color: "var(--brand-text)", fontWeight: 700, fontSize: 12, fontFamily: "inherit" }}>{det === n.id ? "Ocultar detalle" : "Ver detalle"}</button>
            </span>
          </div>
          {det === n.id && <AporteDetalle r={row} />}
          {actions(n)}
        </div>
      ); })}
      {rows.length > 0 && (
        <div className="tnum" style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", fontWeight: 800, background: "var(--brand-50)", borderRadius: 10 }}><span>Total de aportes</span><span>{money(total)}</span></div>
      )}
      {rows.length === 0 && <div style={{ color: "var(--ink-500)", fontSize: 14 }}>Aún no hay sesiones en la historia clínica. Registra el procedimiento de cada sesión con «+ Registrar procedimiento».</div>}

      {movements.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700, minHeight: 36, display: "flex", alignItems: "center" }}>Pagos y atenciones de la agenda ({movements.length})</summary>
          {movements.map((t) => (
            <div key={t.ord + t.t} style={{ display: "flex", gap: 12, padding: "8px 0", borderTop: "1px solid var(--line)", alignItems: "center" }}>
              <Icon name={t.icon} style={{ color: "var(--brand-600)" }} />
              <div style={{ fontSize: 14 }}>{t.t}<div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{t.d}</div></div>
            </div>
          ))}
        </details>
      )}
      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>Próximas citas</div>
      {next.map((c) => (
        <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 14, padding: "8px 0", borderTop: "1px solid var(--line)" }}>
          <span className="tnum"><b>{labelShort(c.date)} {hm(c.slot)}</b> · {c.s}</span>
          <span style={{ padding: "3px 9px", borderRadius: 999, fontSize: 12, fontWeight: 700, background: `var(--st-${c.st}-bg)`, color: `var(--st-${c.st}-fg)` }}>{STATUS_LABEL[c.st]}</span>
        </div>
      ))}
      {next.length === 0 && <span style={{ fontSize: 13, color: "var(--ink-500)" }}>Sin citas próximas</span>}
    </>
  );
}

// ───────────── Datos ─────────────
export function TabDatos({ p }: { p: Patient }) {
  const field = (label: string, value: string, set: (v: string) => void) => (
    <label key={label} className={s.field}>{label}<input value={value} onChange={(e) => set(e.target.value)} className={s.input} style={{ height: 46, fontSize: 15, borderRadius: 12, padding: "0 14px" }} /></label>
  );
  return (
    <>
      <div className={s.g2}>
        {field("Nombre completo", p.name, (v) => patchPatient(p.id, { name: v }))}
        <label className={s.field}>Tipo de documento
          <select value={docTypeOf(p) ?? ""} onChange={(e) => patchPatient(p.id, { docType: (e.target.value || undefined) as DocType | undefined, dni: normalizeDoc(e.target.value, p.dni) })} className={s.input} style={{ height: 46, fontSize: 15, borderRadius: 12, padding: "0 14px" }}>
            <option value="">Elige…</option>{DOC_TYPES.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
          </select>
        </label>
        {field("Número de documento", p.dni, (v) => patchPatient(p.id, { dni: normalizeDoc(docTypeOf(p), v) }))}
        {field("Celular", p.phone, (v) => patchPatient(p.id, { phone: v }))}
        {field("Correo", p.email ?? "", (v) => patchPatient(p.id, { email: v }))}
        {field("Alertas médicas", p.alerts.join(", "), (v) => patchPatient(p.id, { alerts: v.split(",").map((x) => x.trim()).filter(Boolean) }))}
      </div>
      <div style={{ fontSize: 12, color: "var(--ink-500)" }}>Las alertas se separan con comas. Los cambios se guardan automáticamente.</div>
    </>
  );
}

// ───────────── Plan de tratamiento ─────────────
export interface PlanSeed { name: string; total: number; price: number }

/** Plan de tratamiento del paciente: un plan de sesiones por cada servicio o tratamiento (con su avance y sus pagos), y los planes de pago en cuotas anteriores. */
export function TabPlan({ p, plan, onCreate, onPay }: { p: Patient; plan: TreatmentPlan | undefined; onCreate: (seed?: PlanSeed[]) => void; onPay: (itemId?: string) => void }) {
  const canFixPlan = useCanFixPayments();
  const [mod] = modStore.useStore();
  const [drafts] = sessionDraftStore.useStore();
  const draft = drafts[p.id];
  const mine = mod.planes.filter((x) => x.pac.toLowerCase() === p.name.toLowerCase());
  const items = planItems(plan);
  const pct = plan ? Math.min(100, Math.round((plan.done / Math.max(1, plan.total)) * 100)) : 0;
  function session(it: PlanItem) {
    if (it.done >= it.total) return toast(`${it.name} ya tiene todas sus sesiones`);
    plansStore.update((all) => ({ ...all, [p.id]: advance(all[p.id], [it.id]) }));
    recordSession(p.id, { itemId: it.id, name: it.name, no: it.done + 1, total: it.total });
    toast(`Sesión registrada · ${it.name} ${it.done + 1} de ${it.total}`);
  }
  function undoSession(it: PlanItem) {
    if (it.done <= 0) return;
    const prev = plansStore.get()[p.id];
    plansStore.update((all) => ({ ...all, [p.id]: unadvance(all[p.id], it.id) }));
    unrecordSession(p.id, it.id, it.done);
    toast(`Última sesión de ${it.name} quitada · ${it.done - 1} de ${it.total}`, () => plansStore.update((all) => ({ ...all, [p.id]: prev })));
  }
  function remove(it: PlanItem) {
    const prev = plansStore.get()[p.id];
    plansStore.update((all) => { const next = removeItem(all[p.id], it.id); const out = { ...all }; if (next) out[p.id] = next; else delete out[p.id]; return out; });
    toast(`${it.name} quitado del plan`, () => plansStore.update((all) => ({ ...all, [p.id]: prev })));
  }
  const bar = (v: number, tone: "main" | "pay" = "main") => (
    <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} style={{ height: 8, borderRadius: 4, background: "var(--brand-100)" }}><div style={{ width: `${v}%`, height: "100%", borderRadius: 4, background: tone === "pay" ? "var(--accent-500)" : "var(--grad-btn)" }} /></div>
  );
  const card: React.CSSProperties = { borderRadius: 16, boxShadow: "inset 0 0 0 1px var(--line)", padding: 20, display: "flex", flexDirection: "column", gap: 12 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {plan ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div>
              <b style={{ fontSize: 18 }}>{items.length === 1 ? "1 tratamiento" : `${items.length} tratamientos`}</b>
              <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)" }}>Sesiones {plan.done} de {plan.total} ({pct}%) · pagado {money(planPaid(plan))} de {money(plan.price)}</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => onCreate()} style={primaryBtn}>+ Agregar tratamiento</button>
              <Link href={`/intranet/agenda?nueva=${encodeURIComponent(p.name)}&serie=1`} style={{ ...outlineBtn, display: "flex", alignItems: "center" }}>Agendar sesiones en serie</Link>
            </div>
          </div>
          <div style={{ ...card, background: "var(--brand-50)", boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
            <b style={{ fontSize: 16 }}>Procedimiento de la sesión</b>
            <span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>Se arma solo con las sesiones que registras y los materiales; suma aquí tus notas. Todo se guarda como un único registro en la historia clínica al finalizar la atención.</span>
            {!isEmptyDraft(draft) && <pre style={{ margin: 0, padding: "10px 12px", borderRadius: 12, background: "var(--surface)", fontFamily: "inherit", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{composeProcedure(draft)}</pre>}
            <textarea aria-label="Notas generales del médico" value={draft?.general ?? ""} onChange={(e) => setGeneralNote(p.id, e.target.value)} rows={2} placeholder="Notas generales del médico para esta sesión (opcional)" style={{ ...fieldStyle, height: "auto", minHeight: 64, padding: "10px 14px", fontSize: 15, resize: "vertical", fontFamily: "inherit" }} />
          </div>
          {items.map((it) => {
            const v = Math.min(100, Math.round((it.done / Math.max(1, it.total)) * 100));
            const pv = Math.min(100, Math.round(((it.paid ?? 0) / Math.max(1, it.price)) * 100));
            const complete = it.done >= it.total;
            return (
              <div key={it.id} style={card}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
                  <b style={{ fontSize: 17 }}>{it.name}</b>
                  <span style={{ padding: "3px 10px", borderRadius: 999, background: complete ? "var(--success-bg)" : "var(--info-bg)", color: complete ? "var(--success-fg)" : "var(--info-fg)", fontSize: 12, fontWeight: 700 }}>{complete ? "Sesiones completas" : "En curso"}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--ink-500)" }}><span>Sesiones</span><b className="tnum" style={{ color: "var(--ink-900)" }}>{it.done} de {it.total} · {v}%</b></div>
                {bar(v)}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--ink-500)" }}><span>Pagado</span><b className="tnum" style={{ color: "var(--ink-900)" }}>{money(it.paid ?? 0)} de {money(it.price)} · saldo {money(itemBalance(it))}</b></div>
                {bar(pv, "pay")}
                <div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{it.initial ? `pago inicial ${money(it.initial)}${initialDue(it) > 0 ? ` (pendiente ${money(initialDue(it))})` : " ✓"} + ` : ""}{money(sessionPrice(it))} por sesión{it.at ? ` · agregado el ${labelShort(it.at)}` : ""}</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => session(it)} disabled={complete} style={{ ...primaryBtn, opacity: complete ? 0.5 : 1 }}>Registrar sesión {Math.min(it.total, it.done + 1)}</button>
                  <button type="button" onClick={() => onPay(it.id)} style={outlineBtn}>Registrar pago</button>
                  {it.done > 0 && canFixPlan && <button type="button" onClick={() => undoSession(it)} style={outlineBtn} title="Corrige una sesión registrada por error">Quitar última sesión</button>}
                  <button type="button" onClick={() => remove(it)} style={{ ...outlineBtn, color: "var(--error-fg)" }}>Quitar</button>
                </div>
                <textarea aria-label={`Nota del médico sobre ${it.name}`} value={draft?.notes[it.id]?.text ?? ""} onChange={(e) => setItemNote(p.id, it.id, it.name, e.target.value)} rows={2} placeholder="Nota del médico sobre este tratamiento (se suma al procedimiento de la sesión)" style={{ ...fieldStyle, height: "auto", minHeight: 56, padding: "10px 14px", fontSize: 14, resize: "vertical", fontFamily: "inherit" }} />
                <ItemPayments pid={p.id} itemId={it.id} />
              </div>
            );
          })}
        </>
      ) : (
        <div style={{ padding: 24, borderRadius: 16, border: "1.5px dashed var(--brand-200)", textAlign: "center", display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
          <b>Sin plan de tratamiento</b>
          <span style={{ fontSize: 14, color: "var(--ink-500)", lineHeight: 1.5 }}>Cada servicio o tratamiento tiene su propio plan de sesiones. Crea el primero y agrega más cuando la evaluación odontológica lo indique, incluso durante una sesión.</span>
          <button type="button" onClick={() => onCreate()} style={primaryBtn}>Crear plan</button>
        </div>
      )}

      {mine.map((m) => {
        const v = Math.min(100, Math.round((m.paid / Math.max(1, m.n)) * 100));
        return (
          <div key={m.id} style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
              <b style={{ fontSize: 17 }}>{m.trat}</b>
              <span style={{ padding: "3px 10px", borderRadius: 999, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 12, fontWeight: 700 }}>Plan de pago en cuotas</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--ink-500)" }}><span>Cuotas pagadas</span><b className="tnum" style={{ color: "var(--ink-900)" }}>{m.paid} de {m.n} · {v}%</b></div>
            {bar(v, "pay")}
            <div style={{ fontSize: 12, color: "var(--warning-fg)", fontWeight: 600 }}>Plan antiguo sin tratamientos: para cobrar, conviértelo con «Crear un plan de sesiones por servicio».</div>
            <div className="tnum" style={{ fontSize: 14, color: "var(--ink-500)" }}>{money(m.cuota)} por cuota · saldo {money((m.n - m.paid) * m.cuota)}{m.disc ? ` · descuento ${m.disc.label}` : ""}</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => onCreate((m.svcs ?? [m.trat]).map((name) => ({ name, total: Math.max(1, Math.ceil(m.n / (m.svcs?.length || 1))), price: Math.round(((m.n * m.cuota) / (m.svcs?.length || 1)) * 100) / 100 })))} style={outlineBtn}>Crear un plan de sesiones por servicio</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ───────────── Archivos ─────────────
export function TabArchivos({ p }: { p: Patient }) {
  const [files] = filesStore.useStore();
  const list: PatientFile[] = files[p.id] ?? [];
  const [viewing, setViewing] = useState<PatientFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [shrink, setShrink] = useState(() => { try { return localStorage.getItem("da-shrink-files") !== "0"; } catch { return true; } });
  const toggleShrink = (v: boolean) => { setShrink(v); try { localStorage.setItem("da-shrink-files", v ? "1" : "0"); } catch { /* sin almacenamiento */ } };
  const consents = list.filter((f) => isConsentFile(f.n));
  async function onFile(e: React.ChangeEvent<HTMLInputElement>, consent = false) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!picked.length) return;
    setBusy(true);
    let ok = 0, saved = 0;
    for (const orig of picked) {
      const c = shrink ? await compressImage(orig) : { file: orig, before: orig.size, after: orig.size, changed: false };
      let f = c.file;
      if (consent) f = new File([f], consentFileName(p.name, todayISO(), orig.name, consents.length + ok + 1), { type: f.type });
      const id = newId();
      const r = await saveFileBlob(p.id, id, f);
      if (!r.ok) { toast(`${orig.name}: ${r.error}`); continue; }
      saved += c.before - c.after;
      const item: PatientFile = { id, n: f.name, s: sizeLabel(f.size), date: todayISO(), ...(r.path ? { path: r.path } : {}) };
      filesStore.update((all) => ({ ...all, [p.id]: [...(all[p.id] ?? []), item] }));
      ok++;
    }
    setBusy(false);
    if (ok && consent) return void toast("Consentimiento firmado guardado en los archivos del paciente");
    if (ok) toast(`${ok === 1 ? "Archivo agregado" : `${ok} archivos agregados`}${saved > 0 ? ` · se ahorraron ${sizeLabel(saved)} al comprimir` : ""}`);
  }
  function remove(f: PatientFile) {
    if (!window.confirm(`¿Quitar «${f.n}» del paciente? El archivo se elimina y no se puede recuperar.`)) return;
    filesStore.update((all) => ({ ...all, [p.id]: (all[p.id] ?? []).filter((x) => x.id !== f.id) }));
    void removeFileBlob(f);
    toast("Archivo quitado");
  }
  const iconBtn: React.CSSProperties = { cursor: "pointer", minHeight: 40, padding: "0 12px", display: "flex", alignItems: "center", gap: 6, borderRadius: 10, border: 0, background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--ink-900)", fontWeight: 700, fontSize: 13, fontFamily: "inherit" };
  return (
    <>
      <label style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 64, borderRadius: 14, border: "1.5px dashed var(--brand-300)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
        <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf" onChange={(e) => void onFile(e)} disabled={busy} aria-label="Subir archivo" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} />
        <Icon name="upload" />{busy ? "Subiendo…" : "Subir radiografía, foto o documento (JPG, PNG, WebP o PDF · hasta 15 MB)"}
      </label>
      <label style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 52, padding: "0 12px", textAlign: "center", borderRadius: 14, border: "1.5px dashed var(--brand-300)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
        <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf" onChange={(e) => void onFile(e, true)} disabled={busy} aria-label="Subir consentimiento firmado" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} />
        <Icon name="file-text" />{consents.length ? `Consentimiento firmado: ${consents.length} guardado${consents.length > 1 ? "s" : ""} · subir otra copia` : "Subir el consentimiento firmado (foto o PDF escaneado)"}
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {([["Tomar foto con la cámara", false], ["Escanear consentimiento con la cámara", true]] as const).map(([t, consent]) => (
          <label key={t} style={{ position: "relative", ...iconBtn, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
            <input type="file" accept="image/*" capture="environment" onChange={(e) => void onFile(e, consent)} disabled={busy} aria-label={t} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} />
            <Icon name="camera" size={16} />{t}
          </label>
        ))}
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.4 }}>
        <input type="checkbox" checked={shrink} onChange={(e) => toggleShrink(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1 }} />
        <span>Comprimir las fotos antes de guardarlas (recomendado): pesan mucho menos y se ven igual en pantalla. Las más grandes se reducen a 2560 px. Los PDF no se modifican. Desmárcalo si necesitas la imagen original.</span>
      </label>
      {list.map((f) => (
        <div key={f.id} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "12px 14px", borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
          <Icon name={kindOf(f.n) === "pdf" ? "file-text" : "file-image"} style={{ color: "var(--brand-600)" }} />
          <button type="button" onClick={() => setViewing(f)} aria-label={`Ver ${f.n}`} style={{ flex: 1, minWidth: 160, textAlign: "left", fontSize: 14, border: 0, background: "transparent", padding: 0, cursor: "pointer", color: "inherit", fontFamily: "inherit" }}>
            <b style={{ textDecoration: "underline", textDecorationColor: "var(--brand-300)" }}>{f.n}</b>
            <div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{f.s} · {labelDate(f.date)}</div>
            {!hasContent(f) && <div style={{ fontSize: 12, fontWeight: 700, color: "var(--warning-fg)" }}>Sin contenido guardado: quítalo y súbelo de nuevo</div>}
          </button>
          <button type="button" onClick={() => setViewing(f)} style={iconBtn}><Icon name="eye" size={16} />Ver</button>
          <button type="button" onClick={() => void downloadPatientFile(f)} aria-label={`Descargar ${f.n}`} style={iconBtn}><Icon name="download" size={16} />Descargar</button>
          <button type="button" aria-label={`Quitar ${f.n}`} onClick={() => remove(f)} style={{ cursor: "pointer", width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--error-fg)", background: "transparent", border: 0 }}><Icon name="trash-2" size={18} /></button>
        </div>
      ))}
      {list.length === 0 && <div style={{ color: "var(--ink-500)", fontSize: 14 }}>Sin archivos todavía.</div>}
      <div style={{ fontSize: 12, color: "var(--ink-500)" }}>{isRemote ? "Los archivos se guardan en almacenamiento privado: solo el personal de la clínica puede abrirlos." : "Modo demo: los archivos se guardan solo en este navegador."}</div>
      {viewing && <FileViewer f={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

// ───────────── Pagos ─────────────
export function TabPagos({ p, onPay }: { p: Patient; onPay: () => void }) {
  const canFix = useCanFixPayments();
  const [payments] = paymentsStore.useStore();
  const [{ appts }] = agendaStore.useStore();
  const brand = useBrand();
  const doctors = useDoctors();
  const pays = payments.filter((x) => samePatientName(x.patient, p.name));
  // Un comprobante por cita: los tratamientos pagados en la misma cita van juntos, con su total.
  const byNo = new Map<string, Payment[]>();
  for (const x of pays.slice().reverse()) byNo.set(x.no, [...(byNo.get(x.no) ?? []), x]);
  const open = (l: Payment[]) => {
    const f = l[0];
    const g = f.apptId ? sessionGroup(f.apptId, payments, appts) : receiptGroup(f.no, payments);
    const doc = g.appt ? doctors.find((d) => d.id === g.appt!.doc)?.full : undefined;
    if (!openSessionReceipt(g, { clinic: brand.name, doctor: doc })) toast("Permite ventanas emergentes para ver el comprobante");
  };
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <b className="tnum" style={{ fontSize: 18 }}>Total pagado {money(pays.filter((x) => !x.voided).reduce((t, x) => t + x.amount, 0))}</b>
        <button type="button" onClick={onPay} style={primaryBtn}>Registrar pago</button>
      </div>
      {pays.length > 0 && !canFix && <div style={{ fontSize: 12, color: "var(--ink-500)" }}>Para corregir o anular un pago, pide a un administrador.</div>}
      {[...byNo.values()].map((l) => {
        const f = l[0], live = l.filter((x) => !x.voided), total = live.reduce((n, x) => n + x.amount, 0);
        return (
          <div key={f.no} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 14px", borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Icon name="banknote" style={{ color: "var(--brand-600)" }} />
              <div style={{ flex: 1, fontSize: 14 }}><b>Comprobante {f.no}</b><div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{f.apptId ? `${apptCode(f.apptId)} · ` : ""}{payLabel(f.date)} · {[...new Set(l.map((x) => x.method))].join(" + ")}</div></div>
              <b className="tnum" style={live.length === 0 ? { textDecoration: "line-through", color: "var(--ink-500)" } : undefined}>{live.length === 0 ? "Anulado · " : ""}{money(live.length ? total : l.reduce((n, x) => n + x.amount, 0))}</b>
            </div>
            {l.map((x) => (
              <div key={x.id} style={{ display: "flex", flexDirection: "column", gap: 6, paddingLeft: 36 }}>
                <div className="tnum" style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: "var(--ink-500)", textDecoration: x.voided ? "line-through" : undefined }}>
                  <span>{x.concept}{x.voided ? " (anulado)" : ""}</span><span>{money(x.amount)}</span>
                </div>
                <div><PaymentFix p={x} /></div>
              </div>
            ))}
            <EmitirSunat group={f.apptId ? sessionGroup(f.apptId, payments, appts) : receiptGroup(f.no, payments)} defaultName={p.name} />
            {live.length > 0 && <button type="button" onClick={() => open(l)} style={{ alignSelf: "flex-start", marginLeft: 36, cursor: "pointer", background: "transparent", border: 0, color: "var(--brand-text)", fontWeight: 700, fontSize: 13, minHeight: 32, fontFamily: "inherit" }}>Ver comprobante de la cita</button>}
          </div>
        );
      })}
      {pays.length === 0 && <div style={{ color: "var(--ink-500)", fontSize: 14 }}>Sin pagos registrados.</div>}
    </>
  );
}
