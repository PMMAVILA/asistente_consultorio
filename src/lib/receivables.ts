"use client";
import { useMemo } from "react";
import { plansStore } from "./clinical";
import { useToday } from "./hooks";
import { pendingCharges, useMod } from "./mod";
import { patientsStore } from "./patients";
import { paymentsStore } from "./payments";
import { type ReceivableLine, receivableLines } from "./reports";

export interface Receivables {
  /** tratamientos con saldo, del más antiguo al más reciente */
  lines: ReceivableLine[];
  /** cobros pendientes antiguos (registrados a mano en Finanzas) que no están enlazados a un tratamiento */
  legacy: ReturnType<typeof pendingCharges>;
  /** total por cobrar: saldos de tratamientos + cobros pendientes antiguos sin enlace (S/) */
  total: number;
  /** cuántas partidas hay por cobrar */
  count: number;
}

/**
 * Lo que la clínica tiene por cobrar, igual en Finanzas, Inicio y el reporte «Detalles de cuentas por cobrar».
 * Los cobros pendientes registrados a mano que sí van enlazados a un tratamiento no se suman aparte: ya están dentro de su saldo.
 */
export function useReceivables(): Receivables | null {
  const today = useToday();
  const [plans] = plansStore.useStore();
  const [patients] = patientsStore.useStore();
  const [payments] = paymentsStore.useStore();
  const { pending } = useMod();
  return useMemo(() => {
    if (!today) return null;
    const lines = receivableLines({ today, patients, plans, payments });
    const legacy = pending.filter((f) => !f.itemId);
    const total = Math.round((lines.reduce((n, l) => n + l.saldo, 0) + legacy.reduce((n, f) => n + f.a, 0)) * 100) / 100;
    return { lines, legacy, total, count: lines.length + legacy.length };
  }, [today, plans, patients, payments, pending]);
}
