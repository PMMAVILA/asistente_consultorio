"use client";
import { useState } from "react";
import { isRemote } from "@/lib/backend/config";
import type { SessionGroup } from "@/lib/receipts";
import { abrirComprobante, emitirComprobante } from "@/lib/sunat/client";
import type { CustomerDocType } from "@/lib/sunat/types";
import { toast } from "@/lib/toast";

const field = { padding: "10px 12px", minHeight: 44, borderRadius: 10, border: "1px solid var(--line)", fontFamily: "inherit", fontSize: 14, background: "var(--surface, #fff)", color: "inherit" } as const;

/** Emite la boleta o factura electrónica (SUNAT) de los cobros de una cita. Solo con la base remota activa. */
export default function EmitirSunat({ group, defaultName }: { group: SessionGroup; defaultName: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [ref, setRef] = useState<{ serie: string; numero: number } | null>(null);
  const [kind, setKind] = useState<"03" | "01">("03");
  const [docNo, setDocNo] = useState("");
  const [name, setName] = useState(defaultName);
  if (!isRemote || !group.lines.length) return null;
  if (done) return (
    <div role="note" style={{ fontSize: 13, padding: "8px 12px", borderRadius: 10, background: "var(--success-bg)", color: "var(--success-fg)", fontWeight: 700 }}>
      Comprobante electrónico {done}
      {ref && <button type="button" onClick={() => void abrirComprobante(ref.serie, ref.numero).then((ok) => { if (!ok) toast("Permite ventanas emergentes para ver el comprobante"); }).catch((e) => toast((e as Error).message))} style={{ display: "block", marginTop: 4, cursor: "pointer", background: "transparent", border: 0, padding: 0, color: "inherit", textDecoration: "underline", fontWeight: 700, fontSize: 13, fontFamily: "inherit" }}>Ver e imprimir (con QR)</button>}
    </div>
  );
  if (!open) return <button type="button" onClick={() => setOpen(true)} style={{ cursor: "pointer", border: 0, padding: 13, minHeight: 48, borderRadius: 12, background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, fontFamily: "inherit" }}>Emitir boleta / factura electrónica</button>;

  const docType: CustomerDocType = kind === "01" ? "6" : docNo.length === 8 ? "1" : docNo ? "4" : "0";
  async function send() {
    setBusy(true);
    try {
      const r = await emitirComprobante(group, kind, { docType, docNo: docNo || "-", name: name.trim() || "CLIENTES VARIOS" });
      setRef({ serie: r.serie, numero: r.numero });
      setDone(`${r.serie}-${r.numero} · ${r.accepted ? "aceptado por SUNAT" : "rechazado: " + r.description}`);
      toast(r.accepted ? "Comprobante aceptado por SUNAT" : "SUNAT rechazó el comprobante");
    } catch (e) {
      toast((e as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <div style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
      <select value={kind} onChange={(e) => setKind(e.target.value as "03" | "01")} style={field} aria-label="Tipo de comprobante">
        <option value="03">Boleta</option><option value="01">Factura (exige RUC)</option>
      </select>
      <input value={docNo} onChange={(e) => setDocNo(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={11} placeholder={kind === "01" ? "RUC (11 dígitos)" : "DNI (opcional hasta S/ 700)"} style={field} />
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre o razón social" style={field} />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={busy} onClick={send} style={{ flex: 1, cursor: "pointer", border: 0, padding: 12, minHeight: 44, borderRadius: 10, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, fontFamily: "inherit" }}>{busy ? "Enviando a SUNAT…" : "Emitir"}</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ cursor: "pointer", border: 0, padding: "12px 16px", borderRadius: 10, background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)", fontFamily: "inherit" }}>Cancelar</button>
      </div>
    </div>
  );
}
