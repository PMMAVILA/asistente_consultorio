"use client";
import { useState } from "react";
import { CloseBtn, Modal, btnOutline, btnPrimary, fieldStyle, labelStyle } from "@/components/ui/kit";
import { ageOn, guardianError, isMinor } from "@/lib/age";
import { patchAnam } from "@/lib/clinical";
import { todayISO } from "@/lib/dates";
import { DOC_TYPES, type DocType, docError, docTypeOf, isDocType, normalizeDoc } from "@/lib/doc-types";
import { newId } from "@/lib/ids";
import { type Patient, patientsStore } from "@/lib/patients";
import { isEmail } from "@/lib/session";
import { toast } from "@/lib/toast";

/** Alta de paciente; se usa desde Pacientes y desde "Nueva cita" (encima del diálogo de la cita, sin perder la navegación). */
export default function NewPatientDialog({ sheet, initial, z, toastText = "Paciente registrado", onClose, onCreated }: {
  sheet: boolean;
  /** datos ya escritos por quien busca (un DNI o un nombre) */
  initial?: { name?: string; dni?: string; docType?: DocType };
  z?: number;
  toastText?: string;
  onClose: () => void;
  onCreated: (p: Patient) => void;
}) {
  const [f, setF] = useState({ name: initial?.name ?? "", docType: (initial?.docType ?? (initial?.dni && /^\d{8}$/.test(initial.dni) ? "1" : "")) as DocType | "", dni: initial?.dni ?? "", birth: "", phone: "", email: "", alerts: "", apoTipo: "" as DocType | "", apoDni: "", apoNom: "" });
  const today = todayISO();
  const age = ageOn(f.birth, today);
  const minor = isMinor(age);
  const [tried, setTried] = useState(false);
  const apoMsg = minor ? guardianError({ apo_tipo: f.apoTipo, apo_dni: f.apoDni, apo_nom: f.apoNom }) : "";
  const v = { name: f.name.trim().length > 4, tipo: isDocType(f.docType), dni: !docError(f.docType, f.dni), birth: !!f.birth && age !== null, apo: !apoMsg, phone: f.phone.replace(/\D/g, "").length >= 9, email: !f.email.trim() || isEmail(f.email.trim()) };
  const border = (ok: boolean) => (tried && !ok ? "2px solid var(--error-fg)" : "1px solid var(--line)");
  const input = (ok: boolean): React.CSSProperties => ({ ...fieldStyle, height: 46, fontSize: 15, border: border(ok) });

  function save() {
    if (!(v.name && v.tipo && v.dni && v.birth && v.apo && v.phone && v.email)) return setTried(true);
    if (patientsStore.get().some((p) => p.dni.toUpperCase() === f.dni.toUpperCase() && docTypeOf(p) === f.docType)) return toast("Ya existe un paciente con ese documento");
    const np: Patient = { id: newId(), name: f.name.trim(), dni: f.dni.toUpperCase(), docType: f.docType as DocType, phone: f.phone, ...(f.email.trim() ? { email: f.email.trim() } : {}), alerts: f.alerts.split(",").map((x) => x.trim()).filter(Boolean) };
    patientsStore.update((l) => [...l, np]);
    // La fecha de nacimiento y el apoderado viven en la historia inicial (única fuente de la edad).
    patchAnam(np.id, { v: { fnac: f.birth, ...(minor ? { apo_tipo: f.apoTipo, apo_dni: f.apoDni.toUpperCase(), apo_nom: f.apoNom.trim().replace(/\s+/g, " ") } : {}) } });
    onCreated(np);
    onClose();
    toast(toastText);
  }

  return (
    <Modal onClose={onClose} width={520} label="Nuevo paciente" sheet={sheet} z={z}>
      <div style={{ padding: 26, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b style={{ fontSize: 22 }}>Nuevo paciente</b><CloseBtn onClick={onClose} /></div>
        <label style={labelStyle}>Nombre completo<input value={f.name} autoComplete="off" onChange={(e) => setF({ ...f, name: e.target.value })} style={input(v.name)} /></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={labelStyle}>Tipo de documento
            <select value={f.docType} onChange={(e) => setF({ ...f, docType: e.target.value as DocType | "", dni: normalizeDoc(e.target.value, f.dni) })} style={input(v.tipo)} aria-invalid={tried && !v.tipo}>
              <option value="">Elige…</option>
              {DOC_TYPES.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
            </select>
          </label>
          <label style={labelStyle}>Número de documento<input value={f.dni} autoComplete="off" inputMode={f.docType === "1" ? "numeric" : "text"} placeholder={DOC_TYPES.find((d) => d.code === f.docType)?.hint ?? "Primero elige el tipo"} disabled={!f.docType} onChange={(e) => setF({ ...f, dni: normalizeDoc(f.docType, e.target.value) })} style={input(v.dni)} /></label>
        </div>
        {tried && !v.tipo && <span role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 600 }}>Elige el tipo de documento de identidad.</span>}
        {tried && v.tipo && !v.dni && <span role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 600 }}>{docError(f.docType, f.dni)}.</span>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={labelStyle}>Fecha de nacimiento<input type="date" value={f.birth} max={today} onChange={(e) => setF({ ...f, birth: e.target.value })} style={input(v.birth)} /></label>
          <label style={labelStyle}>Celular<input value={f.phone} type="tel" autoComplete="off" onChange={(e) => setF({ ...f, phone: e.target.value })} style={input(v.phone)} /></label>
        </div>
        {tried && !v.birth && <span role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 600 }}>Ingresa la fecha de nacimiento (no puede ser posterior a hoy): con ella se calcula la edad.</span>}
        {age !== null && <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)", fontWeight: 600 }}>Edad: {age} {age === 1 ? "año" : "años"}{minor ? " · menor de edad" : ""}</div>}
        {minor && (
          <fieldset style={{ border: 0, padding: 12, margin: 0, borderRadius: 12, background: "var(--warning-bg)", display: "grid", gap: 10 }}>
            <legend style={{ fontWeight: 800, fontSize: 13, color: "var(--warning-fg)", padding: "0 6px" }}>Apoderado (obligatorio para atender a un menor)</legend>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label style={labelStyle}>Tipo de documento
                <select value={f.apoTipo} onChange={(e) => setF({ ...f, apoTipo: e.target.value as DocType | "", apoDni: normalizeDoc(e.target.value, f.apoDni) })} style={input(!tried || isDocType(f.apoTipo))}>
                  <option value="">Elige…</option>
                  {DOC_TYPES.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
                </select>
              </label>
              <label style={labelStyle}>Número de documento<input value={f.apoDni} autoComplete="off" disabled={!f.apoTipo} inputMode={f.apoTipo === "1" ? "numeric" : "text"} onChange={(e) => setF({ ...f, apoDni: normalizeDoc(f.apoTipo, e.target.value) })} style={input(!tried || !docError(f.apoTipo, f.apoDni))} /></label>
            </div>
            <label style={labelStyle}>Nombres y apellidos completos del apoderado<input value={f.apoNom} autoComplete="off" placeholder="Tal como figuran en su documento" onChange={(e) => setF({ ...f, apoNom: e.target.value })} style={input(!tried || f.apoNom.trim().split(/\s+/).filter((w) => w.length >= 2).length >= 2)} /></label>
            {tried && apoMsg && <span role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 700 }}>{apoMsg}.</span>}
          </fieldset>
        )}
        <label style={labelStyle}>Correo electrónico (opcional)
          <input value={f.email} type="email" inputMode="email" autoComplete="off" placeholder="nombre@correo.com" onChange={(e) => setF({ ...f, email: e.target.value })} style={input(v.email)} />
          {tried && !v.email && <span role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 500 }}>Revisa el correo, por ejemplo nombre@correo.com</span>}
        </label>
        <label style={labelStyle}>Alertas médicas (separadas por coma)<input value={f.alerts} placeholder="Ej. Alergia a la penicilina, Diabetes" onChange={(e) => setF({ ...f, alerts: e.target.value })} style={{ ...fieldStyle, height: 46, fontSize: 15 }} /></label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" onClick={onClose} style={btnOutline}>Cancelar</button>
          <button type="button" onClick={save} style={btnPrimary()}>Guardar paciente</button>
        </div>
      </div>
    </Modal>
  );
}
