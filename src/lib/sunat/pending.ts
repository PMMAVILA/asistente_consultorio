"use client";
import { useSyncExternalStore } from "react";
import { defaultKV, isNetworkError, isOffline } from "../backend/offline";
import { getCtx } from "../backend/sync";
import { toast } from "../toast";
import { emitirPayload } from "./client";
import { type PendingEmission, createPending } from "./pending-core";

let list: PendingEmission[] = [];
const listeners = new Set<() => void>();
const set = (l: PendingEmission[]) => { list = l; listeners.forEach((f) => f()); };

const core = createPending({
  kv: defaultKV,
  send: (e) => emitirPayload({ type: e.type, paymentNo: e.paymentNo, customer: e.customer, items: e.items, issuedAt: e.at }),
  isNetworkError,
  online: () => !isOffline(),
  onChange: set,
  onDone: (e, r) => toast(r.accepted ? `Comprobante ${r.serie}-${r.numero} emitido y aceptado por SUNAT` : `SUNAT rechazó el comprobante pendiente de ${e.customer.name}: ${r.description}`),
});

/** Comprobantes por emitir de esta clínica (se actualiza solo). */
export const usePendingEmissions = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => void listeners.delete(cb); }, () => list, () => list);

export const queueEmission = (e: PendingEmission) => core.add(e);
export const cancelEmission = (paymentNo: string) => { const c = getCtx(); return c ? core.cancel(c.clinicId, paymentNo) : Promise.resolve(); };
/** Emite lo pendiente (si hay internet y sesión). Se llama al terminar de enviar la cola y cada 30 s. */
export async function flushPendingEmissions() { const c = getCtx(); if (c) await core.flush(c.clinicId, ""); else set(await core.all()); }
export async function retryPendingEmissions() { const c = getCtx(); if (c) { await core.retryFailed(c.clinicId); await core.flush(c.clinicId, ""); } }
/** Carga la lista guardada en el equipo (al abrir la app). */
export const loadPendingEmissions = async () => set(await core.all());
