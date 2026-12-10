import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type KV, getOffline, setOffline } from "./offline";
import { createQueue } from "./queue";
import { defineSpec, discardFailed, flushQueue, queueSave, registerStore, setCtx, setQueueUser, useQueueStorage } from "./sync";

const memKV = (): KV & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>();
  return { data, get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v), keys: async () => [...data.keys()], del: async (k) => void data.delete(k), clear: async () => data.clear() };
};
const tick = () => new Promise((r) => setTimeout(r, 15));

describe("cola de cambios", () => {
  it("junta los cambios de un store: conserva la partida y actualiza el último", async () => {
    const q = createQueue(() => memKV());
    const kv = memKV(); const qq = createQueue(() => kv);
    await qq.enqueue("payments", "u1", ["a"], ["a", "b"]);
    await qq.enqueue("payments", "u1", ["a", "b"], ["a", "b", "c"]);
    const [e] = await qq.all();
    expect(e).toMatchObject({ base: ["a"], latest: ["a", "b", "c"], count: 2 });
    expect(await qq.counts("u1")).toEqual({ queued: 1, failed: 0 });
    expect(await qq.counts("otra")).toEqual({ queued: 0, failed: 0 });
    await qq.setError("payments", "x");
    expect(await qq.counts("u1")).toEqual({ queued: 1, failed: 1 });
    await qq.enqueue("payments", "u1", [], ["z"]); // un cambio nuevo limpia el error para reintentar
    expect((await qq.all())[0].error).toBeUndefined();
    await qq.remove("payments");
    expect(await qq.all()).toEqual([]);
    void q;
  });
});

describe("escritura sin conexión", () => {
  const db = {} as SupabaseClient;
  let kv: ReturnType<typeof memKV>;
  const stores: Record<string, unknown> = {};
  const save = { payments: vi.fn(async (_p: unknown, _n: unknown) => undefined), mod: vi.fn(async () => undefined) };
  beforeEach(() => {
    kv = memKV(); useQueueStorage(() => kv);
    for (const n of ["payments", "mod"] as const) {
      stores[n] = ["viejo"]; save[n].mockClear();
      defineSpec(n, { tables: [n], load: async () => ["servidor"], save: save[n] as never });
      registerStore(n, { hydrate: (v) => { stores[n] = v; }, reset: () => undefined });
    }
    setCtx({ db, clinicId: "c" }); setQueueUser("u1"); setOffline(true);
  });
  afterEach(() => { setOffline(false); setCtx(null); setQueueUser(null); });

  it("un cobro queda en cola, se ve en pantalla y no se envía todavía", async () => {
    stores.payments = ["viejo", "nuevo"];
    queueSave("payments", ["viejo"], ["viejo", "nuevo"]);
    await tick();
    expect(save.payments).not.toHaveBeenCalled();
    expect(stores.payments).toEqual(["viejo", "nuevo"]);
    expect(getOffline().queued).toBe(1);
  });
  it("lo que no es nota ni cobro se deshace con aviso", async () => {
    stores.mod = ["cambiado"];
    queueSave("mod", ["viejo"], ["cambiado"]);
    await tick();
    expect(stores.mod).toEqual(["viejo"]);
    expect(getOffline().queued).toBe(0);
  });
  it("al volver la conexión se envía la diferencia y la cola queda vacía", async () => {
    queueSave("payments", ["viejo"], ["viejo", "nuevo"]);
    await tick(); setOffline(false);
    await flushQueue();
    expect(save.payments).toHaveBeenCalledWith(["viejo"], ["viejo", "nuevo"], expect.anything());
    expect(getOffline().queued).toBe(0);
    expect(kv.data.size).toBe(0);
  });
  it("si la red se cae otra vez conserva lo pendiente", async () => {
    queueSave("payments", ["viejo"], ["viejo", "nuevo"]);
    await tick(); setOffline(false);
    save.payments.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await flushQueue();
    expect(getOffline().offline).toBe(true);
    expect(getOffline().queued).toBe(1);
  });
  it("si el servidor lo rechaza queda marcado para revisar y se puede descartar", async () => {
    queueSave("payments", ["viejo"], ["viejo", "nuevo"]);
    await tick(); setOffline(false);
    save.payments.mockRejectedValueOnce({ message: "receipt_no_taken" });
    await flushQueue();
    expect(getOffline()).toMatchObject({ queued: 1, failed: 1 });
    await discardFailed();
    expect(getOffline()).toMatchObject({ queued: 0, failed: 0 });
    expect(kv.data.size).toBe(0);
  });
  it("un cambio que falla por red con la sesión abierta también queda en cola", async () => {
    setOffline(false);
    save.payments.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    queueSave("payments", ["viejo"], ["viejo", "nuevo"]);
    await tick();
    expect(getOffline()).toMatchObject({ offline: true, queued: 1 });
    expect(stores.payments).toEqual(["viejo"]);
  });
});
