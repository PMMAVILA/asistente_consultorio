"use client";
import { useRef, useState } from "react";
import type { PatientFile } from "@/lib/clinical";
import { newId } from "@/lib/ids";
import { todayISO } from "@/lib/dates";
import { checkPatientFile, compressImage, removeFileBlob, saveFileBlob, sizeLabel } from "@/lib/patient-files";
import { toast } from "@/lib/toast";
import FileViewer from "../pacientes/FileViewer";

const FOLDER = "egresos";
const btn: React.CSSProperties = { cursor: "pointer", minHeight: 44, borderRadius: 12, border: 0, background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--line)", fontWeight: 700, fontSize: 14, fontFamily: "inherit", color: "var(--brand-text)" };

/** Sube los archivos elegidos al almacenamiento y devuelve sus registros; los que fallan se avisan y se omiten. */
export async function uploadEvidence(files: File[]): Promise<PatientFile[]> {
  const out: PatientFile[] = [];
  for (const orig of files) {
    const f = (await compressImage(orig)).file;
    const id = newId();
    const r = await saveFileBlob(FOLDER, id, f);
    if (!r.ok) { toast(`${orig.name}: ${r.error}`); continue; }
    out.push({ id, n: f.name, s: sizeLabel(f.size), date: todayISO(), ...(r.path ? { path: r.path } : {}) });
  }
  return out;
}
export const dropEvidence = (f: PatientFile) => removeFileBlob(f);

/** Selector de evidencia: fotos/PDF de la transferencia. `required` solo cambia el texto; la regla la aplica el guardado. */
export function EvidenceField({ files, onChange, required, busy }: { files: File[]; onChange: (f: File[]) => void; required: boolean; busy?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const bad = picked.map((f) => checkPatientFile(f)).find(Boolean);
    setErr(bad ?? "");
    onChange([...files, ...picked.filter((f) => !checkPatientFile(f))]);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: `inset 0 0 0 1px ${required && !files.length ? "var(--warning-fg)" : "var(--line)"}` }}>
      <b style={{ fontSize: 14 }}>Evidencia del pago · {required ? "obligatoria" : "opcional"}</b>
      <span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>{required ? "Desde S/ 2,000 (o US$ 500) la ley de bancarización exige sustentar el pago: sube la captura de la transferencia, el voucher o un PDF." : "Puedes adjuntar la captura de la transferencia o el voucher. Es obligatoria desde S/ 2,000 (o US$ 500)."}</span>
      {files.map((f, i) => (
        <span key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
          <span>{f.name} · {sizeLabel(f.size)}</span>
          <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} style={{ cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontFamily: "inherit" }}>Quitar</button>
        </span>
      ))}
      <input ref={ref} type="file" accept="image/*,application/pdf" multiple hidden onChange={pick} aria-label="Adjuntar evidencia del pago" />
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} style={btn}>{files.length ? "+ Agregar otro archivo" : "Adjuntar captura o PDF"}</button>
      {err && <span role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</span>}
    </div>
  );
}

/** Evidencia ya guardada de una compra: se ve, y quien puede corregir agrega o quita. */
export function EvidenceList({ list, canEdit, onAdd, onRemove, required }: { list: PatientFile[]; canEdit: boolean; onAdd: (f: File[]) => Promise<void>; onRemove: (f: PatientFile) => void; required: boolean }) {
  const [view, setView] = useState<PatientFile | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, padding: 12, borderRadius: 12, boxShadow: `inset 0 0 0 1px ${required && !list.length ? "var(--warning-fg)" : "var(--line)"}` }}>
      <b>Evidencia del pago</b>
      {required && !list.length && <span style={{ color: "var(--warning-fg)", fontWeight: 600, fontSize: 13 }}>Falta: esta compra supera el límite de bancarización (S/ 2,000 o US$ 500). Adjunta la captura de la transferencia.</span>}
      {!list.length && !required && <span style={{ color: "var(--ink-500)", fontSize: 13 }}>Sin evidencia adjunta (opcional en este monto).</span>}
      {list.map((f) => (
        <span key={f.id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <button type="button" onClick={() => setView(f)} style={{ cursor: "pointer", border: 0, background: "transparent", padding: 0, textDecoration: "underline", fontWeight: 700, fontFamily: "inherit", color: "inherit", textAlign: "left" }}>{f.n}</button>
          {canEdit && <button type="button" onClick={() => { if (window.confirm(`¿Quitar «${f.n}»?`)) onRemove(f); }} style={{ cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontFamily: "inherit" }}>Quitar</button>}
        </span>
      ))}
      {canEdit && (
        <>
          <input ref={ref} type="file" accept="image/*,application/pdf" multiple hidden aria-label="Adjuntar evidencia del pago" onChange={async (e) => { const p = Array.from(e.target.files ?? []); e.target.value = ""; setBusy(true); try { await onAdd(p); } finally { setBusy(false); } }} />
          <button type="button" disabled={busy} onClick={() => ref.current?.click()} style={btn}>{busy ? "Subiendo…" : "Adjuntar captura o PDF"}</button>
        </>
      )}
      {view && <FileViewer f={view} onClose={() => setView(null)} />}
    </div>
  );
}
