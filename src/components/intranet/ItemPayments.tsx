"use client";
import { useState } from "react";
import { useCanFixPayments } from "@/lib/payment-perms";
import { money, paymentsStore } from "@/lib/payments";
import { agendaStore } from "@/lib/agenda-store";
import { receiptGroup, sessionGroup } from "@/lib/receipts";
import EmitirSunat from "./EmitirSunat";
import PaymentFix from "./PaymentFix";

/**
 * Pagos de un tratamiento del plan con sus acciones de corrección (corregir monto o método, anular y restablecer).
 * Se usa en la ficha del paciente (plegado) y en el módulo de Planes (abierto).
 */
export default function ItemPayments({ pid, itemId, defaultOpen = false }: { pid: number; itemId: string; defaultOpen?: boolean }) {
  const canFix = useCanFixPayments();
  const [all] = paymentsStore.useStore();
  const [{ appts }] = agendaStore.useStore();
  const [open, setOpen] = useState(defaultOpen);
  const mine = all.filter((x) => x.itemId === itemId && x.patientId === pid).sort((a, b) => b.at.localeCompare(a.at));
  const live = mine.filter((x) => !x.voided).length;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} style={{ cursor: "pointer", alignSelf: "flex-start", minHeight: 36, padding: 0, background: "transparent", border: 0, color: "var(--brand-text)", fontWeight: 700, fontSize: 13, fontFamily: "inherit" }}>
        {open ? "Ocultar pagos" : `Ver pagos y corregir (${mine.length})`}
      </button>
      {open && (
        <>
          {mine.length === 0 && <span style={{ fontSize: 13, color: "var(--ink-500)" }}>Aún no hay pagos registrados para este tratamiento.</span>}
          {mine.length > 0 && !canFix && <span style={{ fontSize: 12, color: "var(--ink-500)" }}>Para corregir o anular un pago, pide a un administrador.</span>}
          {mine.map((x) => (
            <div key={x.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)", opacity: x.voided ? 0.7 : 1 }}>
              <div className="tnum" style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, textDecoration: x.voided ? "line-through" : undefined }}>
                <span>{new Date(x.at).toLocaleDateString("es-PE", { day: "2-digit", month: "short" })} · {x.method} · {x.no}{x.voided ? " (anulado)" : ""}</span><b>{money(x.amount)}</b>
              </div>
              <div><PaymentFix p={x} /></div>
              {!x.voided && mine.find((y) => !y.voided && (y.apptId ? y.apptId === x.apptId : y.no === x.no)) === x && <EmitirSunat group={x.apptId ? sessionGroup(x.apptId, all, appts) : receiptGroup(x.no, all)} defaultName={x.patient} />}
            </div>
          ))}
          {live > 1 && <span className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{live} pagos vigentes</span>}
        </>
      )}
    </div>
  );
}
