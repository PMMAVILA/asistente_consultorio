import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type KV, getOffline, setOffline } from "./offline";
import { applyIds, changedIds, conflictIds, createQueue, pickRecords, splitIds } from "./queue";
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
  const save = { payments: vi.fn(async () => undefined), mod: vi.fn(async () => undefined) };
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

describe("registros pendientes", () => {
  it("encuentra los ids que cambiaron en listas, citas y notas por paciente", () => {
    expect(changedIds([{ id: 1, a: 1 }, { id: 2, a: 1 }], [{ id: 1, a: 1 }, { id: 2, a: 2 }, { id: 3 }])).toEqual(["2", "3"]);
    expect(changedIds({ appts: [{ id: 5, st: "x" }], nid: 0 }, { appts: [{ id: 5, st: "y" }], nid: 9 })).toEqual(["5"]);
    expect(changedIds({ 1: [{ id: 10 }] }, { 1: [{ id: 10 }, { id: 11 }], 2: [{ id: 20 }] }).sort()).toEqual(["11", "20"]);
    expect(changedIds([{ id: 1 }, { id: 2 }], [{ id: 1 }])).toEqual(["2"]);
    expect(changedIds([{ id: 1 }], [{ id: 1 }])).toEqual([]);
  });
  it("aplica solo algunos cambios a la partida", () => {
    const base = [{ id: 1, v: "a" }], latest = [{ id: 1, v: "b" }, { id: 2, v: "n" }];
    expect(applyIds(base, latest, ["2"])).toEqual([{ id: 1, v: "a" }, { id: 2, v: "n" }]);
    expect(applyIds({ appts: base, nid: 1 }, { appts: latest, nid: 1 }, ["1"])).toEqual({ appts: [{ id: 1, v: "b" }], nid: 1 });
    expect(splitIds({ 1: [] }, { 1: [] })).toBeNull();
    expect(splitIds(base, latest)).toEqual(["1", "2"]);
  });
});

describe("un cambio rechazado no frena a los demás", () => {
  const db = {} as SupabaseClient;
  it("envía los buenos, deja el rechazado marcado y lo marca en pantalla", async () => {
    const kv = memKV(); useQueueStorage(() => kv);
    const sent: unknown[] = [];
    const saveFn = vi.fn(async (_p: unknown, next: unknown) => {
      const ids = (next as { id: number }[]).map((x) => x.id);
      if (ids.includes(2) && ids.length === 3) throw { message: "appointments_no_overlap", code: "23P01" }; // todo junto falla
      if (ids.includes(2)) throw { message: "appointments_no_overlap", code: "23P01" };
      sent.push(ids);
    });
    let local: unknown = [];
    defineSpec("payments", { tables: ["payments"], load: async () => [], save: saveFn as never });
    registerStore("payments", { hydrate: (v) => { local = v; }, reset: () => undefined });
    setCtx({ db, clinicId: "c" }); setQueueUser("u1"); setOffline(true);
    queueSave("payments", [{ id: 1 }], [{ id: 1 }, { id: 2 }, { id: 3 }]);
    await tick(); setOffline(false);
    await flushQueue();
    expect(sent).toContainEqual([1, 3]);
    expect(getOffline()).toMatchObject({ queued: 1, failed: 1 });
    const [rest] = await createQueue(() => kv).all();
    expect(changedIds(rest.base, rest.latest)).toEqual(["2"]);
    expect(rest.error).toMatch(/horario/i);
    void local; setCtx(null); setQueueUser(null);
  });
});

describe("conflictos entre equipos", () => {
  const base = [{ id: 1, t: "a" }, { id: 2, t: "b" }, { id: 3, t: "c" }];
  it("detecta solo los registros que cambiaron en ambos lados", () => {
    const mine = [{ id: 1, t: "a1" }, { id: 2, t: "b" }, { id: 3, t: "c1" }, { id: 9, t: "nuevo" }];
    const server = [{ id: 1, t: "a2" }, { id: 2, t: "b2" }, { id: 3, t: "c" }];
    expect(conflictIds(base, mine, server)).toEqual(["1"]); // el 2 solo lo cambió el servidor; el 3 y el 9, solo yo
  });
  it("si el servidor borró un registro que yo edité, es conflicto", () => {
    expect(conflictIds(base, [{ id: 1, t: "x" }, base[1], base[2]], [base[1], base[2]])).toEqual(["1"]);
  });
  it("sin cambios del servidor no hay conflicto", () => {
    expect(conflictIds(base, [{ id: 1, t: "x" }, base[1], base[2]], base)).toEqual([]);
  });
  it("pickRecords devuelve los registros por id, también dentro de un diccionario por paciente", () => {
    const notes = { 7: [{ id: 11, t: "n1" }, { id: 12, t: "n2" }], 8: [{ id: 13, t: "n3" }] };
    expect(pickRecords(notes, ["12", "13"])).toEqual([{ id: 12, t: "n2" }, { id: 13, t: "n3" }]);
  });
});
