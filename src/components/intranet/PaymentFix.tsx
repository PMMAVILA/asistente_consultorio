"use client";
import { useEffect, useState } from "react";
import { btnOutline, btnPrimary, chipStyle, fieldStyle } from "@/components/ui/kit";
import { type PaymentAuditEntry, auditText, fetchPaymentAudit } from "@/lib/backend/payment-audit";
import { isRemote } from "@/lib/backend/config";
import { changePaymentDate, correctPayment, deletePayment, setVoided } from "@/lib/finance";
import { limaDateOf } from "@/lib/reports";
import { todayISO } from "@/lib/dates";
import { useCanFixPayments } from "@/lib/payment-perms";
import { PAY_METHODS, type PayMethod, type Payment, money } from "@/lib/payments";
import { apptCode } from "@/lib/receipts";
import { documentosDe, vigente } from "@/lib/sunat/client";
import { confirmarAnulacion } from "@/lib/sunat/void-guard";
import { toast } from "@/lib/toast";

/**
 * Acciones para un pago registrado por error: corregir el monto o el método, o anularlo (retornar).
 * Si el pago es de un tratamiento del plan, su «pagado» (y el descuento, si lo tuvo) se ajusta solo; anular se puede deshacer.
 */
function History({ id, refresh }: { id: number; refresh: string }) {
  const [rows, setRows] = useState<PaymentAuditEntry[] | null>(null);
  useEffect(() => { void fetchPaymentAudit(id).then(setRows).catch(() => setRows([])); }, [id, refresh]);
  if (rows === null) return <span style={{ fontSize: 12, color: "var(--ink-500)" }}>Cargando historial…</span>;
  if (rows.length === 0) return <span style={{ fontSize: 12, color: "var(--ink-500)" }}>Sin correcciones: este pago está como se registró.</span>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--ink-500)", lineHeight: 1.45 }}>
      {rows.map((r) => (
        <span key={r.id}><b style={{ color: "var(--ink-900)" }}>{new Date(r.at).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</b> · {r.by_name ?? "—"} · {auditText(r)}</span>
      ))}
    </div>
  );
}

/** Cambiar la fecha de uno o varios cobros (pagos retroactivos). Disponible para todo el personal; no toca montos ni saldos. */
export function PaymentDate({ ps, onDone }: { ps: Payment[]; onDone?: () => void }) {
  const live = ps.filter((x) => !x.voided);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [err, setErr] = useState("");
  if (live.length === 0) return null;
  const cur = limaDateOf(live[0].at);
  const small = { ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13 } as const;
  if (!open) return <button type="button" onClick={() => { setDay(cur); setErr(""); setOpen(true); }} style={small}>Cambiar fecha</button>;
  function save() {
    const r = changePaymentDate(live, day);
    if (!r.ok) return setErr(r.error);
    setOpen(false);
    toast(day === cur ? "La fecha no cambió" : `Fecha del cobro cambiada al ${day.split("-").reverse().join("/")}`);
    onDone?.();
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 12, boxShadow: "inset 0 0 0 1.5px var(--brand-200)", width: "100%", boxSizing: "border-box" }}>
      <label style={{ fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", gap: 4 }}>Fecha del cobro (puede ser anterior a hoy)
        <input type="date" value={day} max={todayISO()} onChange={(e) => { setDay(e.target.value); setErr(""); }} aria-label="Fecha del cobro" style={{ ...fieldStyle, height: 42, fontSize: 15 }} />
      </label>
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => setOpen(false)} style={small}>Cancelar</button>
        <button type="button" onClick={save} style={{ ...btnPrimary(), minHeight: 36, padding: "0 14px", fontSize: 13 }}>Guardar fecha</button>
      </div>
    </div>
  );
}

/**
 * Formulario «Corregir pago»: monto, método, concepto y fecha. Si el cobro tiene una boleta o factura vigente ante SUNAT,
 * el monto y el concepto no se tocan (el comprobante no coincidiría): primero se anula con nota de crédito.
 */
export function PaymentEditor({ p, onClose }: { p: Payment; onClose: () => void }) {
  const [amount, setAmount] = useState(String(p.amount));
  const [method, setMethod] = useState<PayMethod>(p.method);
  const [concept, setConcept] = useState(p.concept);
  const [day, setDay] = useState(limaDateOf(p.at));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const small = { ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13 } as const;
  const code = p.apptId ? apptCode(p.apptId) : p.no;
  async function save() {
    const n = parseFloat(amount.replace(",", "."));
    const money0 = Math.round(n * 100) !== Math.round(p.amount * 100), text0 = concept.trim() !== p.concept;
    setBusy(true);
    try {
      if (isRemote && (money0 || text0)) {
        let doc; try { doc = vigente(await documentosDe(code)); } catch { doc = undefined; }
        if (doc) return setErr(`Este cobro tiene la ${doc.doc_type === "01" ? "factura" : "boleta"} ${doc.serie}-${doc.numero} vigente ante SUNAT: el monto y el concepto ya no se pueden cambiar. Anula el comprobante con una nota de crédito, corrige y vuelve a emitirlo. El método y la fecha sí se pueden corregir.`);
      }
      const r = correctPayment(p, { amount: n, method, concept });
      if (!r.ok) return setErr(r.error);
      if (day !== limaDateOf(p.at)) { const d = changePaymentDate([p], day); if (!d.ok) return setErr(d.error); }
      toast(`Pago corregido · ${money(n)} (${method})`);
      onClose();
    } finally { setBusy(false); }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 12, boxShadow: "inset 0 0 0 1.5px var(--brand-200)", width: "100%", boxSizing: "border-box" }}>
      <label style={{ fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", gap: 4 }}>Monto correcto (S/)
        <input value={amount} inputMode="decimal" className="tnum" onChange={(e) => { setAmount(e.target.value); setErr(""); }} aria-label="Monto correcto" style={{ ...fieldStyle, height: 42, fontSize: 15 }} />
      </label>
      <div style={{ fontSize: 12, fontWeight: 700 }}>Método de pago</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {PAY_METHODS.map((m) => <button key={m} type="button" aria-pressed={m === method} onClick={() => { setMethod(m); setErr(""); }} style={chipStyle(m === method, { padding: "8px 12px" })}>{m}</button>)}
      </div>
      <label style={{ fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", gap: 4 }}>Concepto
        <input value={concept} onChange={(e) => { setConcept(e.target.value); setErr(""); }} aria-label="Concepto del pago" style={{ ...fieldStyle, height: 42, fontSize: 15 }} />
      </label>
      <label style={{ fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", gap: 4 }}>Fecha del cobro
        <input type="date" value={day} max={todayISO()} onChange={(e) => { setDay(e.target.value); setErr(""); }} aria-label="Fecha del cobro" style={{ ...fieldStyle, height: 42, fontSize: 15 }} />
      </label>
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600, lineHeight: 1.45 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={onClose} style={small}>Cancelar</button>
        <button type="button" disabled={busy} onClick={() => void save()} style={{ ...btnPrimary(), minHeight: 36, padding: "0 14px", fontSize: 13 }}>{busy ? "Guardando…" : "Guardar corrección"}</button>
      </div>
    </div>
  );
}

/** Botón «Corregir pago» para cada cobro de un grupo (cita o comprobante). Solo administrador. */
export function CorregirPago({ lines }: { lines: Payment[] }) {
  const can = useCanFixPayments();
  const [sel, setSel] = useState<number | null>(null);
  const live = lines.filter((x) => !x.voided);
  if (!can || live.length === 0) return null;
  const cur = live.find((x) => x.id === sel);
  const small = { ...btnOutline, minHeight: 44, fontSize: 14 } as const;
  if (cur) return <PaymentEditor key={cur.id} p={cur} onClose={() => setSel(null)} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {live.map((x) => (
        <button key={x.id} type="button" onClick={() => setSel(x.id)} style={small}>Corregir pago{live.length > 1 ? ` · ${x.concept}` : ""} · {money(x.amount)}</button>
      ))}
    </div>
  );
}

export default function PaymentFix({ p }: { p: Payment }) {
  const can = useCanFixPayments();
  const [showHist, setShowHist] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [editing, setEditing] = useState(false);
  const small = { ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13 } as const;
  const code = p.apptId ? apptCode(p.apptId) : p.no;
  const [stamp, setStamp] = useState("");
  const hist = isRemote && can ? (
    <>
      <button type="button" onClick={() => setShowHist(!showHist)} aria-expanded={showHist} style={{ ...small, border: 0, boxShadow: "none", background: "transparent", color: "var(--brand-text)", padding: "0 4px" }}>{showHist ? "Ocultar historial" : "Historial"}</button>
      {showHist && <div style={{ flexBasis: "100%" }}><History id={p.id} refresh={stamp} /></div>}
    </>
  ) : null;
  const touch = () => setStamp(String(Date.now()));

  const del = (
    <button type="button" onClick={() => setConfirmDel(true)} style={{ ...small, color: "var(--error-fg)" }}>Eliminar</button>
  );
  const confirmBox = (
    <div role="alertdialog" aria-label="Confirmar eliminación" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 12, background: "var(--error-bg)", width: "100%", boxSizing: "border-box" }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--error-fg)", lineHeight: 1.45 }}>
        ¿Eliminar este pago de {money(p.amount)} para siempre? No se puede deshacer{p.itemId && !p.voided ? "; el tratamiento recupera ese saldo" : ""}. Solo quedará el registro en el historial.
      </span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setConfirmDel(false)} style={small}>No, conservar</button>
        <button type="button" onClick={() => { void confirmarAnulacion(code).then((ok) => { if (!ok) return; deletePayment(p); toast(`Pago de ${money(p.amount)} eliminado definitivamente`); }); }} style={{ ...small, background: "var(--error-fg)", color: "#fff", boxShadow: "none" }}>Sí, eliminar</button>
      </div>
    </div>
  );

  if (!can) return <PaymentDate ps={[p]} onDone={touch} />;
  if (confirmDel) return confirmBox;
  if (p.voided) {
    return <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><button type="button" onClick={() => { setVoided(p, false); touch(); toast("Pago restablecido"); }} style={small}>Restablecer</button>{del}{hist}</span>;
  }
  if (!editing) {
    return (
      <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" onClick={() => setEditing(true)} style={small}>Corregir</button>
        <PaymentDate ps={[p]} onDone={touch} />
        <button type="button" onClick={() => { void confirmarAnulacion(code).then((ok) => { if (!ok) return; setVoided(p, true); touch(); toast(`Pago de ${money(p.amount)} anulado${p.itemId ? " · el tratamiento recuperó ese saldo" : ""}`, () => { setVoided(p, false); touch(); }); }); }} style={{ ...small, color: "var(--error-fg)" }}>Anular</button>
        {del}
        {hist}
      </span>
    );
  }
  return <PaymentEditor p={p} onClose={() => { setEditing(false); touch(); }} />;
}
