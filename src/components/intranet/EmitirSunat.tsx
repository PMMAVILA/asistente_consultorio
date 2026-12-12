"use client";
import { useCallback, useEffect, useState } from "react";
import { isRemote } from "@/lib/backend/config";
import { isNetworkError, useOffline } from "@/lib/backend/offline";
import { getCtx } from "@/lib/backend/sync";
import { modStore } from "@/lib/mod";
import { hasRole } from "@/lib/roles";
import { currentUser, sessionStore } from "@/lib/session";
import { cancelEmission, queueEmission, retryPendingEmissions, usePendingEmissions } from "@/lib/sunat/pending";
import type { SessionGroup } from "@/lib/receipts";
import { setVoided } from "@/lib/finance";
import { money } from "@/lib/payments";
import { CorregirPago } from "./PaymentFix";
import { confirmarAnulacion } from "@/lib/sunat/void-guard";
import { type EmittedDoc, abrirComprobante, anularComprobante, documentosDe, emitirComprobante, itemsOf, vigente } from "@/lib/sunat/client";
import type { CustomerDocType } from "@/lib/sunat/types";
import { toast } from "@/lib/toast";

const field = { padding: "10px 12px", minHeight: 44, borderRadius: 10, border: "1px solid var(--line)", fontFamily: "inherit", fontSize: 14, background: "var(--surface, #fff)", color: "inherit" } as const;
const link = { cursor: "pointer", background: "transparent", border: 0, padding: 0, color: "inherit", textDecoration: "underline", fontWeight: 700, fontSize: 13, fontFamily: "inherit" } as const;
const NAME: Record<string, string> = { "01": "Factura", "03": "Boleta", "07": "Nota de crédito" };

/** Emite, reimprime y anula (nota de crédito) la boleta o factura electrónica de los cobros de una cita. Solo con la base remota activa. */
export default function EmitirSunat({ group, defaultName, anularCobro = false }: { group: SessionGroup; defaultName: string; /** muestra también «Anular cobro» (para las vistas que no tienen su propio botón de anulación) */ anularCobro?: boolean }) {
  const [session] = sessionStore.useStore();
  const [mod] = modStore.useStore();
  const isAdmin = hasRole(currentUser(session, mod), "Administrador");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [docs, setDocs] = useState<EmittedDoc[]>([]);
  const [kind, setKind] = useState<"03" | "01">("03");
  const [docNo, setDocNo] = useState("");
  const [name, setName] = useState(defaultName);
  const code = group.code;
  const { offline } = useOffline();
  const pendingAll = usePendingEmissions();
  const pending = pendingAll.find((p) => p.paymentNo === group.code && p.clinicId === getCtx()?.clinicId);
  const reload = useCallback(() => documentosDe(code).then(setDocs).catch(() => {}), [code]);
  useEffect(() => { if (isRemote) void reload(); }, [reload]);
  if (!isRemote || (!group.lines.length && !docs.length)) return null;

  const accepted = docs.filter((d) => d.status === "aceptado");
  const active = vigente(docs);
  const docType: CustomerDocType = kind === "01" ? "6" : docNo.length === 8 ? "1" : docNo ? "4" : "0";

  const show = (d: EmittedDoc) => void abrirComprobante(d.serie, d.numero).then((ok) => { if (!ok) toast("Permite ventanas emergentes para ver el comprobante"); }).catch((e) => toast((e as Error).message));
  const customer = () => ({ docType, docNo: docNo || "-", name: name.trim() || "CLIENTES VARIOS" });
  /** Sin internet: el comprobante se guarda en este equipo y se emite solo al volver la conexión (con la fecha de hoy del cobro). */
  async function saveForLater() {
    const ctx = getCtx();
    if (!ctx) return toast("Inicia sesión para guardar el comprobante");
    await queueEmission({ paymentNo: code, clinicId: ctx.clinicId, userId: sessionStore.get()?.userId ?? "", type: kind, customer: customer(), items: itemsOf(group), at: new Date().toISOString() });
    toast("Guardado: el comprobante se emitirá al volver el internet");
    setOpen(false);
  }
  async function send() {
    if (offline) return void saveForLater();
    setBusy(true);
    try {
      const r = await emitirComprobante(group, kind, customer());
      toast(r.accepted ? `${r.serie}-${r.numero} aceptado por SUNAT` : `SUNAT rechazó el comprobante: ${r.description}`);
      setOpen(false);
      await reload();
    } catch (e) { if (isNetworkError(e)) await saveForLater(); else toast((e as Error).message); } finally { setBusy(false); }
  }
  async function voidCobro() {
    setBusy(true);
    try {
      if (!(await confirmarAnulacion(code))) return;
      const lines = group.lines;
      lines.forEach((x) => setVoided(x, true));
      toast(`Cobro de ${money(group.total)} anulado · ya no cuenta en finanzas ni en reportes`, () => lines.forEach((x) => setVoided(x, false)));
      await reload();
    } finally { setBusy(false); }
  }
  async function annul(d: EmittedDoc) {
    if (!window.confirm(`¿Anular ${d.serie}-${d.numero} con una nota de crédito por el total? No se puede deshacer.`)) return;
    setBusy(true);
    try {
      const r = await anularComprobante(d.serie, d.numero);
      toast(r.accepted ? `Nota de crédito ${r.serie}-${r.numero} aceptada` : `SUNAT rechazó la nota: ${r.description}`);
      await reload();
      if (r.accepted && group.lines.length > 0 && window.confirm(`Nota de crédito aceptada.\n\n¿Anular también ${group.lines.length > 1 ? "los cobros" : "el cobro"} de esta cita (${money(group.total)}) en Finanzas?\n\nAceptar: deja de contar en finanzas y reportes.\nCancelar: el dinero queda registrado (por ejemplo, para emitir otro comprobante).`)) {
        group.lines.forEach((x) => setVoided(x, true));
        toast("Cobro anulado · ya no cuenta en finanzas ni en reportes");
      }
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {accepted.map((d) => (
        <div key={d.serie + d.numero} role="note" style={{ fontSize: 13, padding: "8px 12px", borderRadius: 10, background: "var(--success-bg)", color: "var(--success-fg)", fontWeight: 700, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <span>{NAME[d.doc_type]} {d.serie}-{d.numero} · aceptada</span>
          <button type="button" onClick={() => show(d)} style={link}>Ver e imprimir</button>
          {isAdmin && d === active && !offline && <button type="button" disabled={busy} onClick={() => void annul(d)} style={{ ...link, color: "var(--error-fg)" }}>Anular</button>}
        </div>
      ))}
      {pending && !active && (
        <div role="note" style={{ fontSize: 13, padding: "8px 12px", borderRadius: 10, background: "var(--warning-bg)", color: "var(--warning-fg)", fontWeight: 700, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <span>{pending.type === "01" ? "Factura" : "Boleta"} pendiente de emitir · {pending.customer.name}{pending.error ? ` · no se pudo: ${pending.error}` : offline ? " · se emitirá al volver el internet" : " · emitiendo…"}</span>
          {pending.error && <button type="button" onClick={() => void retryPendingEmissions()} style={link}>Reintentar</button>}
          <button type="button" onClick={() => { if (window.confirm("¿Cancelar el comprobante pendiente? No se emitirá.")) void cancelEmission(code); }} style={{ ...link, color: "var(--error-fg)" }}>Cancelar</button>
        </div>
      )}
      {!active && !pending && group.lines.length > 0 && !open && (
        <button type="button" onClick={() => setOpen(true)} style={{ cursor: "pointer", border: 0, padding: 13, minHeight: 48, borderRadius: 12, background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, fontFamily: "inherit" }}>{offline ? "Guardar boleta / factura para emitir al volver el internet" : "Emitir boleta / factura electrónica"}</button>
      )}
      {open && !active && !pending && (
        <div style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
          <select value={kind} onChange={(e) => setKind(e.target.value as "03" | "01")} style={field} aria-label="Tipo de comprobante">
            <option value="03">Boleta</option><option value="01">Factura (exige RUC)</option>
          </select>
          <input value={docNo} onChange={(e) => setDocNo(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={11} placeholder={kind === "01" ? "RUC (11 dígitos)" : "DNI (opcional hasta S/ 700)"} style={field} />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre o razón social" style={field} />
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={busy} onClick={() => void send()} style={{ flex: 1, cursor: "pointer", border: 0, padding: 12, minHeight: 44, borderRadius: 10, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, fontFamily: "inherit" }}>{busy ? "Enviando a SUNAT…" : offline ? "Guardar para después" : "Emitir"}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ cursor: "pointer", border: 0, padding: "12px 16px", borderRadius: 10, background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)", fontFamily: "inherit" }}>Cancelar</button>
          </div>
        </div>
      )}
      <CorregirPago lines={group.lines} />
      {anularCobro && isAdmin && group.lines.length > 0 && (
        <button type="button" disabled={busy} onClick={() => void voidCobro()} style={{ cursor: "pointer", border: 0, padding: 13, minHeight: 48, borderRadius: 12, background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)", color: "var(--error-fg)", fontWeight: 700, fontSize: 14, fontFamily: "inherit" }}>Anular cobro · {money(group.total)}</button>
      )}
    </div>
  );
}
