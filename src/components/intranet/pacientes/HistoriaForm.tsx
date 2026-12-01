"use client";
import { hasRole } from "@/lib/roles";
import { useState } from "react";
import { btnOutline, btnPrimary, fieldStyle, labelStyle } from "@/components/ui/kit";
import { type Appt, STATUS_LABEL, hm } from "@/lib/agenda";
import { agendaStore } from "@/lib/agenda-store";
import { addNote, notesStore } from "@/lib/clinical";
import { dayPayments } from "@/lib/clinical-history";
import { labelShort, todayISO } from "@/lib/dates";
import { useDoctors } from "@/lib/doctors";
import { useMod } from "@/lib/mod";
import { type Patient, samePatientName } from "@/lib/patients";
import { money, paymentsStore } from "@/lib/payments";
import { currentUser, sessionStore } from "@/lib/session";
import { clearDraft, composeProcedure, sessionDraftStore } from "@/lib/session-draft";
import { toast } from "@/lib/toast";

/**
 * Registro de la sesión en la historia clínica: fecha, odontólogo, cita (de donde salen los aportes) y procedimiento narrado.
 * Se usa en la ficha del paciente y al terminar una atención.
 */
export default function HistoriaForm({ p, appt, autoFocus, onDone }: { p: Patient; appt?: Appt | null; autoFocus?: boolean; onDone?: () => void }) {
  const doctors = useDoctors();
  const { data: mod } = useMod();
  const [session] = sessionStore.useStore();
  const [payments] = paymentsStore.useStore();
  const [allNotes] = notesStore.useStore();
  const [{ appts }] = agendaStore.useStore();
  const me = currentUser(session, mod);
  const recent = appts.filter((a) => samePatientName(a.p, p.name) && !["cancelada", "bloqueo", "no-show", "reprogramada"].includes(a.st)).sort((x, y) => y.date.localeCompare(x.date) || y.slot - x.slot).slice(0, 10);
  const firstAppt = appt ?? recent.find((a) => a.date === todayISO()) ?? null;
  const docOf = (a: Appt | null) => doctors.find((d) => d.id === a?.doc)?.full ?? (hasRole(me, "Doctor") ? doctors.find((d) => d.id === me?.agenda)?.full : undefined) ?? "";
  const [date, setDate] = useState(firstAppt?.date ?? todayISO());
  const [doc, setDoc] = useState(docOf(firstAppt));
  const [apptId, setApptId] = useState(firstAppt ? String(firstAppt.id) : "");
  const [drafts] = sessionDraftStore.useStore();
  // El procedimiento arranca con lo automático de la sesión (sesiones del plan, materiales) y las notas del médico: un solo registro.
  const [text, setText] = useState(() => composeProcedure(drafts[p.id]));
  const [manual, setManual] = useState("");
  const [tried, setTried] = useState(false);
  const mine = payments.filter((x) => samePatientName(x.patient, p.name));
  // Cobros que ya respaldan el aporte de la sesión elegida: los de su cita o, sin cita, los de ese día.
  const pagos = apptId ? mine.filter((x) => x.apptId === Number(apptId) && !x.voided) : dayPayments(date, allNotes[p.id] ?? [], mine);
  const cobrado = Math.round(pagos.reduce((n, x) => n + x.amount, 0) * 100) / 100;
  const comprobantes = [...new Set(pagos.map((x) => x.no))].join(", ");
  const aporteManual = manual.trim() === "" ? undefined : parseFloat(manual.replace(",", "."));
  const manualBad = aporteManual !== undefined && !(aporteManual >= 0);
  const ok = text.trim().length >= 3 && !!date && !manualBad;

  function pickAppt(id: string) {
    setApptId(id);
    const a = recent.find((x) => String(x.id) === id);
    if (a) { setDate(a.date); setDoc(docOf(a) || doc); }
  }
  function save() {
    if (!ok) return setTried(true);
    addNote(p.id, text.trim(), date, { ...(doc ? { doc } : {}), ...(apptId ? { apptId: Number(apptId) } : {}), ...(aporteManual !== undefined ? { aporte: aporteManual } : {}), ...(session?.userId ? { author: session.userId } : {}) });
    clearDraft(p.id);
    setText(""); setManual(""); setTried(false);
    toast("Procedimiento agregado a la historia clínica");
    onDone?.();
  }
  const inp = { ...fieldStyle, height: 44, fontSize: 15 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
        <label style={labelStyle}>Sesión (cita)
          <select value={apptId} onChange={(e) => pickAppt(e.target.value)} style={inp}>
            <option value="">Sin cita (registro manual)</option>
            {recent.map((a) => <option key={a.id} value={a.id}>{labelShort(a.date)} {hm(a.slot)} · {a.s} · {STATUS_LABEL[a.st]}</option>)}
          </select>
        </label>
        <label style={labelStyle}>Fecha
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inp} />
        </label>
        <label style={labelStyle}>Odontólogo que realizó el procedimiento
          <select value={doc} onChange={(e) => setDoc(e.target.value)} style={inp}>
            <option value="">— Elegir —</option>
            {doctors.map((d) => <option key={d.id} value={d.full}>{d.full}</option>)}
          </select>
        </label>
      </div>
      <label style={labelStyle}>Procedimiento (automático + notas del médico; puedes completarlo)
        <textarea value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Ej. Conductometría: lima 10 (18 mm). Se instrumentó hasta la lima 40 (18 mm). Irrigación con hipoclorito puro." style={{ ...fieldStyle, height: "auto", minHeight: 96, padding: "10px 14px", fontSize: 15, resize: "vertical", fontFamily: "inherit" }} />
      </label>
      {tried && text.trim().length < 3 && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>Escribe el procedimiento realizado.</div>}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)", flex: 1, minWidth: 220, lineHeight: 1.45 }}>
          <b style={{ color: "var(--ink-900)" }}>Aporte de la sesión: {aporteManual !== undefined && !manualBad ? `${money(aporteManual)} (anotado a mano)` : money(cobrado)}</b>
          <div>
            {aporteManual !== undefined
              ? "Es un monto escrito a mano: no es un cobro y no aparece en Finanzas."
              : cobrado > 0
                ? `${pagos.length === 1 ? "1 cobro" : `${pagos.length} cobros`} ${apptId ? "de esa cita" : "de ese día, sin cita"} (${comprobantes}). Se actualiza solo si cambian los pagos.`
                : apptId ? "Aún no hay cobros en esa cita; cuando los registres, el aporte se completa solo." : "No hay cobros de este paciente ese día."}
          </div>
        </div>
        <label style={{ ...labelStyle, width: 190 }}>Aporte anotado a mano (S/)
          <input value={manual} inputMode="decimal" className="tnum" onChange={(e) => setManual(e.target.value)} placeholder="Solo registros antiguos" style={inp} />
        </label>
      </div>
      {aporteManual !== undefined && !manualBad && cobrado > 0 && (
        <div role="alert" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>
          <span style={{ flex: 1, minWidth: 220 }}>Ya hay {money(cobrado)} cobrados {apptId ? "en esta cita" : "ese día"} ({comprobantes}). El monto a mano los reemplazaría en la historia y no coincidiría con Finanzas.</span>
          <button type="button" onClick={() => setManual("")} style={{ ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13 }}>Usar lo cobrado</button>
        </div>
      )}
      {manualBad && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>El aporte debe ser un monto válido.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        {onDone && <button type="button" onClick={onDone} style={btnOutline}>Más tarde</button>}
        <button type="button" onClick={save} style={btnPrimary(ok)}>Agregar a la historia clínica</button>
      </div>
    </div>
  );
}
