import type { KV } from "../backend/offline";
import type { Customer, DocType, Item } from "./types";

/** Comprobante electrónico que se pidió sin internet y se emite al volver la conexión. */
export interface PendingEmission {
  paymentNo: string; clinicId: string; userId: string; type: DocType; customer: Customer; items: Item[];
  /** instante del cobro/pedido (se usa como fecha de emisión si no pasaron más de 3 días) */ at: string;
  /** motivo por el que SUNAT o el servidor lo rechazó (queda a la espera de revisión) */ error?: string;
}
export class EmitError extends Error { constructor(message: string, readonly status: number) { super(message); } }
export interface EmitResult { serie: string; numero: number; accepted: boolean; description: string }

const PREFIX = "e:";
const key = (clinicId: string, paymentNo: string) => `${PREFIX}${clinicId}:${paymentNo}`;

/** Cola de comprobantes por emitir, guardada en el KV del equipo (disco del agente o navegador). */
export function createPending(o: { kv: () => KV; send: (e: PendingEmission) => Promise<EmitResult>; isNetworkError: (e: unknown) => boolean; online: () => boolean; onChange?: (all: PendingEmission[]) => void; onDone?: (e: PendingEmission, r: EmitResult) => void }) {
  const all = async (): Promise<PendingEmission[]> => {
    const kv = o.kv();
    const out: PendingEmission[] = [];
    for (const k of await kv.keys()) if (k.startsWith(PREFIX)) { const v = (await kv.get(k)) as PendingEmission | undefined; if (v) out.push(v); }
    return out.sort((a, b) => a.at.localeCompare(b.at));
  };
  const changed = async () => o.onChange?.(await all());
  let running: Promise<void> | null = null;
  return {
    all,
    async add(e: PendingEmission) { await o.kv().set(key(e.clinicId, e.paymentNo), e); await changed(); },
    async cancel(clinicId: string, paymentNo: string) { await o.kv().del(key(clinicId, paymentNo)); await changed(); },
    /** Emite lo pendiente, del más antiguo al más reciente. Sin internet no hace nada; un rechazo deja el comprobante marcado y sigue con los demás. */
    flush(clinicId: string, userId: string): Promise<void> {
      if (running) return running;
      running = (async () => {
        if (!o.online()) return;
        for (const e of (await all()).filter((x) => x.clinicId === clinicId && !x.error)) {
          try {
            const r = await o.send(e);
            await o.kv().del(key(e.clinicId, e.paymentNo));
            o.onDone?.(e, r);
          } catch (err) {
            if (o.isNetworkError(err)) break; // se vuelve a intentar al volver la conexión
            if (err instanceof EmitError && err.status === 409) { await o.kv().del(key(e.clinicId, e.paymentNo)); continue; } // la cita ya tiene su comprobante
            await o.kv().set(key(e.clinicId, e.paymentNo), { ...e, error: err instanceof Error ? err.message : "No se pudo emitir" });
          }
        }
        void userId;
        await changed();
      })().finally(() => { running = null; });
      return running;
    },
    /** Quita la marca de error para volver a intentarlo. */
    async retryFailed(clinicId: string) { for (const e of (await all()).filter((x) => x.clinicId === clinicId && x.error)) { const { error: _x, ...rest } = e; void _x; await o.kv().set(key(e.clinicId, e.paymentNo), rest); } await changed(); },
  };
}
