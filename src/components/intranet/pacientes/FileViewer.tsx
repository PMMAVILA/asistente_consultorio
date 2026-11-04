"use client";
import { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { CloseBtn, Modal, btnOutline, btnPrimary } from "@/components/ui/kit";
import type { PatientFile } from "@/lib/clinical";
import { kindOf, loadFileBlob } from "@/lib/patient-files";
import { toast } from "@/lib/toast";

/** Descarga un archivo del paciente con su nombre original. */
export async function downloadPatientFile(f: PatientFile) {
  const b = await loadFileBlob(f);
  if (!b) return toast("Este archivo no tiene contenido guardado: súbelo de nuevo");
  const url = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.n;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Visor de un archivo del paciente: fotos y PDF se leen dentro de la pantalla; todo se puede descargar. */
export default function FileViewer({ f, onClose }: { f: PatientFile; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");
  const kind = kindOf(f.n);
  useEffect(() => {
    let alive = true, made = "";
    void loadFileBlob(f).then((b) => {
      if (!alive) return;
      if (!b) return setState("missing");
      made = URL.createObjectURL(b);
      setUrl(made);
      setState("ok");
    });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [f]);
  return (
    <Modal onClose={onClose} width={920} label={`Archivo ${f.n}`} z={130}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 22, minHeight: 240 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <b style={{ flex: 1, fontSize: 17, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.n}</b>
          <CloseBtn onClick={onClose} />
        </div>
        {state === "loading" && <div role="status" style={{ padding: 40, textAlign: "center", color: "var(--ink-500)" }}>Cargando archivo…</div>}
        {state === "missing" && (
          <div role="alert" style={{ padding: 16, borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 14, fontWeight: 600, lineHeight: 1.5 }}>
            Este archivo solo tiene el registro del nombre (se agregó antes de activar el almacenamiento) o ya no está disponible. Quítalo y súbelo de nuevo para poder leerlo.
          </div>
        )}
        {state === "ok" && url && kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={f.n} style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain", alignSelf: "center", borderRadius: 10, background: "var(--surface-2, #f4f6f5)" }} />
        )}
        {state === "ok" && url && kind === "pdf" && <iframe title={f.n} src={url} style={{ width: "100%", height: "70vh", border: 0, borderRadius: 10, background: "#fff" }} />}
        {state === "ok" && kind === "other" && <div style={{ padding: 16, color: "var(--ink-500)", fontSize: 14 }}>Este tipo de archivo no se puede leer aquí. Descárgalo para abrirlo.</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          {state === "ok" && url && <button type="button" onClick={() => window.open(url, "_blank", "noopener")} style={btnOutline}>Abrir en otra pestaña</button>}
          <button type="button" onClick={() => void downloadPatientFile(f)} disabled={state !== "ok"} style={{ ...btnPrimary(state === "ok"), display: "flex", alignItems: "center", gap: 8 }}><Icon name="download" size={18} />Descargar</button>
        </div>
      </div>
    </Modal>
  );
}
