"use client";
import { useState } from "react";
import { btnOutline, btnPrimary, fieldStyle, labelStyle } from "@/components/ui/kit";
import { type Appt, STATUS_LABEL, hm } from "@/lib/agenda";
import { agendaStore } from "@/lib/agenda-store";
import { addNote } from "@/lib/clinical";
import { labelShort, todayISO } from "@/lib/dates";
import { useDoctors } from "@/lib/doctors";
import { useMod } from "@/lib/mod";
import { type Patient, samePatientName } from "@/lib/patients";
import { money, paymentsStore } from "@/lib/payments";
import { currentUser, sessionStore } from "@/lib/session";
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
  const [{ appts }] = agendaStore.useStore();
  const me = currentUser(session, mod);
  const recent = appts.filter((a) => samePatientName(a.p, p.name) && !["cancelada", "bloqueo", "no-show", "reprogramada"].includes(a.st)).sort((x, y) => y.date.localeCompare(x.date) || y.slot - x.slot).slice(0, 10);
  const firstAppt = appt ?? recent.find((a) => a.date === todayISO()) ?? null;
  const docOf = (a: Appt | null) => doctors.find((d) => d.id === a?.doc)?.full ?? (me?.rol === "Doctor" ? doctors.find((d) => d.id === me.agenda)?.full : undefined) ?? "";
  const [date, setDate] = useState(firstAppt?.date ?? todayISO());
  const [doc, setDoc] = useState(docOf(firstAppt));
  const [apptId, setApptId] = useState(firstAppt ? String(firstAppt.id) : "");
  const [text, setText] = useState("");
  const [manual, setManual] = useState("");
  const [tried, setTried] = useState(false);
  const cobrado = apptId ? Math.round(payments.filter((x) => x.apptId === Number(apptId) && !x.voided).reduce((n, x) => n + x.amount, 0) * 100) / 100 : 0;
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
      <label style={labelStyle}>Procedimiento (narración de la sesión)
        <textarea value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Ej. Conductometría: lima 10 (18 mm). Se instrumentó hasta la lima 40 (18 mm). Irrigación con hipoclorito puro." style={{ ...fieldStyle, height: "auto", minHeight: 96, padding: "10px 14px", fontSize: 15, resize: "vertical", fontFamily: "inherit" }} />
      </label>
      {tried && text.trim().length < 3 && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>Escribe el procedimiento realizado.</div>}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)", flex: 1, minWidth: 200, lineHeight: 1.45 }}>
          <b style={{ color: "var(--ink-900)" }}>Aporte de la sesión: {aporteManual !== undefined && !manualBad ? money(aporteManual) : apptId ? money(cobrado) : "según los cobros del día"}</b>
          <div>{aporteManual !== undefined ? "Anotado a mano." : apptId ? "Sale de los cobros registrados en esa cita; se actualiza solo." : "Se calcula con lo cobrado a este paciente ese día."}</div>
        </div>
        <label style={{ ...labelStyle, width: 190 }}>Aporte anotado a mano (S/)
          <input value={manual} inputMode="decimal" className="tnum" onChange={(e) => setManual(e.target.value)} placeholder="Solo registros antiguos" style={inp} />
        </label>
      </div>
      {manualBad && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>El aporte debe ser un monto válido.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        {onDone && <button type="button" onClick={onDone} style={btnOutline}>Más tarde</button>}
        <button type="button" onClick={save} style={btnPrimary(ok)}>Agregar a la historia clínica</button>
      </div>
    </div>
  );
}
