"use client";
import { labelDate, todayISO } from "./dates";
import { type HistoryRow, historyHtml } from "./clinical-history";

/** Abre la historia clínica en una ventana lista para imprimir o guardar como PDF. Devuelve false si el navegador bloqueó la ventana. */
export function openHistory(o: { clinic: string; patient: { name: string; dni?: string; doc?: string; guardian?: string }; rows: HistoryRow[] }): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(historyHtml({ ...o, date: labelDate, today: todayISO() }));
  w.document.close();
  return true;
}
