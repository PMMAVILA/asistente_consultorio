"use client";
import { useCallback, useEffect, useState } from "react";
import { moduleLicensed, useLicense } from "@/lib/license";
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
import { type EmittedDoc, type FreeLines, abrirComprobante, anularComprobante, documentosDe, emitirComprobante, itemsOf, vigente } from "@/lib/sunat/client";
import type { CustomerDocType, FreeCode } from "@/lib/sunat/types";
import { anamnesisStore } from "@/lib/clinical";
import { boletaCustomer, isMinorRecord } from "@/lib/age";
import { todayISO } from "@/lib/dates";
import { patientsStore } from "@/lib/patients";
import { toast } from "@/lib/toast";

const field = { padding: "10px 12px", minHeight: 44, borderRadius: 10, border: "1px solid var(--line)", fontFamily: "inherit", fontSize: 14, background: "var(--surface, #fff)", color: "inherit" } as const;
const link = { cursor: "pointer", background: "transparent", border: 0, padding: 0, color: "inherit", textDecoration: "underline", fontWeight: 700, fontSize: 13, fontFamily: "inherit" } as const;
const NAME: Record<string, string> = { "01": "Factura", "03": "Boleta", "07": "Nota de crédito" };
/** Motivos de entrega gratuita (catálogo 07 de SUNAT). */
const FREE_LABEL: Record<FreeCode, string> = {
  "16": "Entrega a trabajadores · gravado (16)", "15": "Bonificación · gravado (15)", "12": "Donación · gravado (12)", "11": "Premio · gravado (11)", "13": "Retiro · gravado (13)", "14": "Publicidad · gravado (14)",
  "21": "Transferencia gratuita · exonerado (21)",
  "34": "Convenio colectivo · inafecto (34)", "31": "Bonificación · inafecto (31)", "32": "Retiro · inafecto (32)", "33": "Muestras médicas · inafecto (33)", "35": "Premio · inafecto (35)", "36": "Publicidad · inafecto (36)", "37": "Transferencia gratuita · inafecto (37)",
};
const FREE_ORDER: FreeCode[] = ["16", "15", "12", "11", "13", "14", "21", "34", "31", "32", "33", "35", "36", "37"];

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
  // Cobros de S/ 0: se emiten como entrega gratuita; SUNAT exige el valor de mercado y el motivo.
  const [freeCfg, setFreeCfg] = useState<Record<number, { code: FreeCode; ref: string }>>({});
  const code = group.code;
  // Boleta de un menor de edad: va a nombre de su apoderado (DNI y nombres de la historia inicial). La factura (RUC) no cambia.
  const [patients] = patientsStore.useStore();
  const [anams] = anamnesisStore.useStore();
  const anam = anams[patients.find((x) => x.name === defaultName)?.id ?? -1];
  const guardian = anam && isMinorRecord(anam.v, todayISO()) ? { tipo: (anam.v.apo_tipo ?? "").trim(), dni: (anam.v.apo_dni ?? "").trim(), name: (anam.v.apo_nom ?? "").trim() } : undefined;
  const { offline } = useOffline();
  const pendingAll = usePendingEmissions();
  const pending = pendingAll.find((p) => p.paymentNo === group.code && p.clinicId === getCtx()?.clinicId);
  const reload = useCallback(() => documentosDe(code).then(setDocs).catch(() => {}), [code]);
  useEffect(() => { if (isRemote) void reload(); }, [reload]);
  const license = useLicense();
  if (!isRemote || (!group.lines.length && !docs.length)) return null;
  // Sin SUNAT en el plan se siguen mostrando los comprobantes ya emitidos, pero no se ofrece emitir.
  if (!moduleLicensed(license, "SUNAT") && !docs.length) return null;

  const accepted = docs.filter((d) => d.status === "aceptado");
  const active = vigente(docs);
  const docType: CustomerDocType = kind === "01" ? "6" : docNo.length === 8 ? "1" : docNo ? "4" : "0";

  const show = (d: EmittedDoc) => void abrirComprobante(d.serie, d.numero).then((ok) => { if (!ok) toast("Permite ventanas emergentes para ver el comprobante"); }).catch((e) => toast((e as Error).message));
  const byGuardian = !!guardian && kind === "03";
  const manual = { docType, docNo: docNo || "-", name: name.trim() || "CLIENTES VARIOS" };
  const billed = boletaCustomer(byGuardian ? guardian : undefined, manual);
  const guardianMissing = billed.error;
  const customer = () => billed.customer;
  const freeLines = group.lines.filter((p) => p.amount === 0);
  const freeOf = (id: number) => freeCfg[id] ?? { code: "16" as FreeCode, ref: "" };
  const refOf = (id: number) => parseFloat(freeOf(id).ref.replace(",", "."));
  const freeMissing = freeLines.some((p) => !(refOf(p.id) > 0));
  const free = (): FreeLines => Object.fromEntries(freeLines.map((p) => [p.id, { code: freeOf(p.id).code, refUnitPrice: Math.round(refOf(p.id) * 100) / 100 }]));
  const needGuardian = () => "Paciente menor de edad: " + guardianMissing.charAt(0).toLowerCase() + guardianMissing.slice(1) + " en su Historia inicial";
  /** Sin internet: el comprobante se guarda en este equipo y se emite solo al volver la conexión (con la fecha de hoy del cobro). */
  async function saveForLater() {
    if (guardianMissing) return toast(needGuardian());
    if (freeMissing) return toast("Indica el valor de mercado de cada entrega gratuita");
    const ctx = getCtx();
    if (!ctx) return toast("Inicia sesión para guardar el comprobante");
    await queueEmission({ paymentNo: code, clinicId: ctx.clinicId, userId: sessionStore.get()?.userId ?? "", type: kind, customer: customer(), items: itemsOf(group, free()), at: new Date().toISOString() });
    toast("Guardado: el comprobante se emitirá al volver el internet");
    setOpen(false);
  }
  async function send() {
    if (guardianMissing) return toast(needGuardian());
    if (freeMissing) return toast("Indica el valor de mercado de cada entrega gratuita");
    if (offline) return void saveForLater();
    setBusy(true);
    try {
      const r = await emitirComprobante(group, kind, customer(), undefined, free());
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
          {byGuardian && (
            <div role="note" style={{ fontSize: 13, fontWeight: 600, padding: "8px 12px", borderRadius: 10, background: guardianMissing ? "var(--warning-bg)" : "var(--surface-2, var(--brand-50))", color: guardianMissing ? "var(--warning-fg)" : "var(--ink-700)" }}>
              {guardianMissing
                ? <>{defaultName} es menor de edad. {guardianMissing} en su Historia inicial para poder emitir la boleta.</>
                : <>{defaultName} es menor de edad: la boleta se emite a nombre de su apoderado.</>}
            </div>
          )}
          <input value={byGuardian ? guardian!.dni : docNo} readOnly={byGuardian} onChange={(e) => setDocNo(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={11} placeholder={kind === "01" ? "RUC (11 dígitos)" : "DNI (opcional hasta S/ 700)"} aria-label={byGuardian ? "Documento del apoderado" : "Documento del cliente"} style={byGuardian ? { ...field, background: "var(--brand-50)", fontWeight: 700 } : field} />
          <input value={byGuardian ? guardian!.name : name} readOnly={byGuardian} onChange={(e) => setName(e.target.value)} placeholder="Nombre o razón social" aria-label={byGuardian ? "Nombres del apoderado" : "Nombre o razón social"} style={byGuardian ? { ...field, background: "var(--brand-50)", fontWeight: 700 } : field} />
          {freeLines.map((p) => (
            <div key={p.id} style={{ display: "grid", gap: 6, padding: 10, borderRadius: 10, background: "var(--surface-2, var(--brand-50))" }}>
              <b style={{ fontSize: 13 }}>Entrega gratuita · {p.concept}</b>
              <span style={{ fontSize: 12, color: "var(--ink-500)" }}>SUNAT pide el valor de mercado aunque no se cobre. El comprobante sale a S/ 0 con la leyenda «transferencia gratuita».</span>
              <input value={freeOf(p.id).ref} inputMode="decimal" onChange={(e) => setFreeCfg((c) => ({ ...c, [p.id]: { ...freeOf(p.id), ref: e.target.value.replace(/[^\d.,]/g, "") } }))} placeholder="Valor de mercado (S/, con IGV si es gravado)" aria-label={`Valor de mercado de ${p.concept}`} style={field} />
              <select value={freeOf(p.id).code} onChange={(e) => setFreeCfg((c) => ({ ...c, [p.id]: { ...freeOf(p.id), code: e.target.value as FreeCode } }))} aria-label={`Motivo de la entrega gratuita de ${p.concept}`} style={field}>
                {FREE_ORDER.map((c) => <option key={c} value={c}>{FREE_LABEL[c]}</option>)}
              </select>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={busy || !!guardianMissing} onClick={() => void send()} style={{ flex: 1, cursor: "pointer", border: 0, padding: 12, minHeight: 44, borderRadius: 10, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, fontFamily: "inherit" }}>{busy ? "Enviando a SUNAT…" : offline ? "Guardar para después" : "Emitir"}</button>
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
