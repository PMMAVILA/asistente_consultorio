import { discountLines, discountOfConcept } from "./charge-discount";
import type { DiscResult } from "./discounts";
import { discountItems, payItem, planItems, plansStore, restoreDiscount } from "./clinical";
import { PAY_METHODS, type PayMethod, type Payment, addPayment, money, paymentsStore } from "./payments";
import { type Range, limaDateOf } from "./reports";

/** Cobros cuya fecha (Lima) cae dentro del rango, de los más recientes a los más antiguos. */
export function paymentsInRange(list: Payment[], range: Range | null): Payment[] {
  return list.filter((p) => !range || (limaDateOf(p.at) >= range.from && limaDateOf(p.at) <= range.to)).sort((a, b) => b.at.localeCompare(a.at));
}

/** Total cobrado por método de pago (solo cobros vigentes), en el orden habitual de los métodos. */
export function totalsByMethod(list: Payment[]): [PayMethod, number][] {
  return PAY_METHODS.map((m): [PayMethod, number] => [m, Math.round(list.filter((p) => !p.voided && p.method === m).reduce((n, p) => n + p.amount, 0) * 100) / 100]);
}

export const sumLive = (list: Payment[]) => Math.round(list.filter((p) => !p.voided).reduce((n, p) => n + p.amount, 0) * 100) / 100;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Anula (o restablece) un cobro. Un cobro anulado no cuenta en finanzas ni en reportes y deja de figurar como pagado en su tratamiento;
 * si tenía un descuento, el precio del tratamiento lo recupera (y al restablecer vuelve a aplicarse), para que el saldo siga cuadrando.
 */
export function setVoided(p: Payment, voided: boolean) {
  paymentsStore.update((l) => l.map((x) => (x.id === p.id ? { ...x, voided: voided ? true : undefined } : x)));
  if (p.itemId && p.patientId !== undefined) {
    const pid = p.patientId, item = p.itemId, share = discountOfConcept(p.concept);
    plansStore.update((all) => {
      if (!all[pid]) return all;
      const paid = payItem(all[pid], item, voided ? -p.amount : p.amount);
      return { ...all, [pid]: voided ? restoreDiscount(paid, item, share) : discountItems(paid, [{ id: item, amt: share }]) };
    });
  }
}

/** Corrige el monto y/o el método de un cobro ya registrado; si pertenece a un tratamiento del plan, su «pagado» se ajusta por la diferencia. */
export function correctPayment(p: Payment, next: { amount: number; method: PayMethod }): { ok: true } | { ok: false; error: string } {
  const amount = round2(next.amount);
  if (p.voided) return { ok: false, error: "El pago está anulado: restablécelo antes de corregirlo" };
  if (!(amount > 0)) return { ok: false, error: "El monto debe ser mayor a S/ 0 (si el pago no corresponde, anúlalo)" };
  if (p.itemId && p.patientId !== undefined) {
    const it = planItems(plansStore.get()[p.patientId]).find((x) => x.id === p.itemId);
    if (it) {
      const max = round2(it.price - ((it.paid ?? 0) - p.amount));
      if (amount > max + 0.005) return { ok: false, error: `El pago supera el saldo del tratamiento (máximo ${money(max)})` };
    }
  }
  paymentsStore.update((l) => l.map((x) => (x.id === p.id ? { ...x, amount, method: next.method } : x)));
  const delta = round2(amount - p.amount);
  if (delta !== 0 && p.itemId && p.patientId !== undefined) {
    const pid = p.patientId, item = p.itemId;
    plansStore.update((all) => (all[pid] ? { ...all, [pid]: payItem(all[pid], item, delta) } : all));
  }
  return { ok: true };
}

/**
 * Elimina un cobro de forma definitiva (a diferencia de anularlo, no queda en la lista). Si seguía vigente y era de un tratamiento del plan,
 * antes se devuelve ese saldo y el descuento, igual que al anularlo; las sesiones del plan no se tocan. La eliminación queda en el historial.
 */
export function deletePayment(p: Payment) {
  const cur = paymentsStore.get().find((x) => x.id === p.id);
  if (!cur) return;
  if (!cur.voided) setVoided(cur, true);
  paymentsStore.update((l) => l.filter((x) => x.id !== p.id));
}

/**
 * Cobro de un tratamiento del plan (desde Finanzas): registra el pago enlazado al tratamiento y al paciente y actualiza lo pagado del plan.
 * Con descuento, se cobra menos, el concepto deja constancia y el precio del tratamiento baja por el descuento. El uso del código lo registra quien llama.
 */
export function chargeToItem(i: { patientId: number; patient: string; itemId: string; concept: string; amount: number; method: PayMethod; date: string; disc?: DiscResult }): Payment {
  const d = discountLines([{ concept: i.concept, amount: i.amount }], i.disc)[0];
  const pay = addPayment({ patient: i.patient, concept: d.concept, amount: d.amount, method: i.method, date: i.date, itemId: i.itemId, patientId: i.patientId });
  plansStore.update((all) => (all[i.patientId] ? { ...all, [i.patientId]: discountItems(payItem(all[i.patientId], i.itemId, d.amount), [{ id: i.itemId, amt: d.share }]) } : all));
  return pay;
}
