"use client";
import { useState } from "react";
import { btnOutline, btnPrimary, chipStyle, fieldStyle } from "@/components/ui/kit";
import { correctPayment, setVoided } from "@/lib/finance";
import { PAY_METHODS, type PayMethod, type Payment, money } from "@/lib/payments";
import { toast } from "@/lib/toast";

/**
 * Acciones para un pago registrado por error: corregir el monto o el método, o anularlo (retornar).
 * Si el pago es de un tratamiento del plan, su «pagado» (y el descuento, si lo tuvo) se ajusta solo; anular se puede deshacer.
 */
export default function PaymentFix({ p }: { p: Payment }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(String(p.amount));
  const [method, setMethod] = useState<PayMethod>(p.method);
  const [err, setErr] = useState("");
  const small = { ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13 } as const;

  if (p.voided) {
    return <button type="button" onClick={() => { setVoided(p, false); toast("Pago restablecido"); }} style={small}>Restablecer</button>;
  }
  if (!editing) {
    return (
      <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => { setAmount(String(p.amount)); setMethod(p.method); setErr(""); setEditing(true); }} style={small}>Corregir</button>
        <button type="button" onClick={() => { setVoided(p, true); toast(`Pago de ${money(p.amount)} anulado${p.itemId ? " · el tratamiento recuperó ese saldo" : ""}`, () => setVoided(p, false)); }} style={{ ...small, color: "var(--error-fg)" }}>Anular</button>
      </span>
    );
  }
  function save() {
    const n = parseFloat(amount.replace(",", "."));
    const r = correctPayment(p, { amount: n, method });
    if (!r.ok) return setErr(r.error);
    setEditing(false);
    toast(`Pago corregido · ${money(n)} (${method})`);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, borderRadius: 12, boxShadow: "inset 0 0 0 1.5px var(--brand-200)", width: "100%", boxSizing: "border-box" }}>
      <label style={{ fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", gap: 4 }}>Monto correcto (S/)
        <input value={amount} inputMode="decimal" className="tnum" onChange={(e) => { setAmount(e.target.value); setErr(""); }} aria-label="Monto correcto" style={{ ...fieldStyle, height: 42, fontSize: 15 }} />
      </label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {PAY_METHODS.map((m) => <button key={m} type="button" aria-pressed={m === method} onClick={() => setMethod(m)} style={chipStyle(m === method, { padding: "8px 12px" })}>{m}</button>)}
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" onClick={() => setEditing(false)} style={small}>Cancelar</button>
        <button type="button" onClick={save} style={{ ...btnPrimary(), minHeight: 36, padding: "0 14px", fontSize: 13 }}>Guardar corrección</button>
      </div>
    </div>
  );
}
