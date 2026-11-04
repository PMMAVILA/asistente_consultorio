"use client";
import { getClient } from "./client";

export interface PaymentAuditEntry {
  id: number; at: string; payment_id: number; action: "corregido" | "anulado" | "restablecido" | "eliminado";
  old_amount: number | null; new_amount: number | null; old_method: string | null; new_method: string | null; old_at?: string | null; new_at?: string | null; by_name: string | null;
}

/** Historial de un cobro (quién lo corrigió o anuló y qué cambió). Solo lo ven los administradores; vacío si no hay base conectada. */
export async function fetchPaymentAudit(paymentId: number): Promise<PaymentAuditEntry[]> {
  const { data } = await getClient().from("payment_audit").select("id, at, payment_id, action, old_amount, new_amount, old_method, new_method, old_at, new_at, by_name").eq("payment_id", paymentId).order("at", { ascending: false }).order("id", { ascending: false });
  return ((data ?? []) as PaymentAuditEntry[]).map((r) => ({ ...r, old_amount: r.old_amount == null ? null : Number(r.old_amount), new_amount: r.new_amount == null ? null : Number(r.new_amount) }));
}

const day = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Lima" });
const m = (n: number | null) => (n == null ? "—" : "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Descripción corta de un movimiento del historial. */
export function auditText(e: PaymentAuditEntry): string {
  const cambios = [
    e.old_amount !== e.new_amount && e.new_amount != null ? `monto ${m(e.old_amount)} → ${m(e.new_amount)}` : "",
    e.old_method && e.new_method && e.old_method !== e.new_method ? `método ${e.old_method} → ${e.new_method}` : "",
    e.old_at && e.new_at && e.old_at !== e.new_at ? `fecha ${day(e.old_at)} → ${day(e.new_at)}` : "",
  ].filter(Boolean).join(" · ");
  const verbo = { corregido: "Corrigió", anulado: "Anuló", restablecido: "Restableció", eliminado: "Eliminó" }[e.action];
  return `${verbo} el pago${e.action === "eliminado" ? ` de ${m(e.old_amount)}` : cambios ? ` (${cambios})` : ""}`;
}
