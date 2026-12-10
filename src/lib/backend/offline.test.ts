import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type KV, createSnapshots, getOffline, isNetworkError, onReconnect, setOffline } from "./offline";
import { defineSpec, queueSave, refresh, registerStore, setCtx } from "./sync";

const memKV = (): KV & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>();
  return { data, get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v), keys: async () => [...data.keys()], del: async (k) => void data.delete(k), clear: async () => data.clear() };
};
afterEach(() => { setOffline(false); onReconnect(null); setCtx(null); vi.useRealTimers(); });

describe("copia local", () => {
  it("guarda y devuelve lo último cargado solo para la misma persona", async () => {
    const kv = memKV(); const s = createSnapshots(() => kv);
    await s.saveMeta({ userId: "u1", staffId: "7", clinicId: "c", email: "a@b.pe" });
    s.saveStore("agenda", { appts: [1, 2] }, 0); s.saveStore("patients", [{ id: 1 }], 0);
    await new Promise((r) => setTimeout(r, 20));
    const got = await s.load("u1");
    expect(got?.data).toEqual({ agenda: { appts: [1, 2] }, patients: [{ id: 1 }] });
    expect(got?.meta).toMatchObject({ staffId: "7", email: "a@b.pe" });
    expect(await s.load("otra-persona")).toBeNull();
  });
  it("sin copia devuelve null y al cerrar sesión se borra todo", async () => {
    const kv = memKV(); const s = createSnapshots(() => kv);
    expect(await s.load("u1")).toBeNull();
    await s.saveMeta({ userId: "u1", staffId: "7", clinicId: "c", email: "e" });
    s.saveStore("agenda", 1, 5);
    await s.clear();
    await new Promise((r) => setTimeout(r, 20));
    expect(kv.data.size).toBe(0);
    expect(await s.load("u1")).toBeNull();
  });
  it("un fallo del almacenamiento no rompe la app", async () => {
    const bad: KV = { get: async () => { throw new Error("x"); }, set: async () => { throw new Error("x"); }, keys: async () => { throw new Error("x"); }, del: async () => { throw new Error("x"); }, clear: async () => { throw new Error("x"); } };
    const s = createSnapshots(() => bad);
    expect(await s.load("u")).toBeNull();
    await expect(s.saveMeta({ userId: "u", staffId: "1", clinicId: "c", email: "e" })).resolves.toBeUndefined();
  });
});

describe("estado de conexión", () => {
  it("reconoce errores de red", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: NetworkError when attempting to fetch resource." })).toBe(true);
    expect(isNetworkError({ message: "row-level security" })).toBe(false);
  });
  it("al volver la conexión avisa una vez y muestra «restablecida» unos segundos", () => {
    vi.useFakeTimers();
    const back = vi.fn(); onReconnect(back);
    setOffline(true, "2026-12-10T10:00:00Z");
    expect(getOffline()).toMatchObject({ offline: true, savedAt: "2026-12-10T10:00:00Z", back: false });
    setOffline(true, "2026-12-10T10:00:00Z");
    expect(back).not.toHaveBeenCalled();
    setOffline(false);
    expect(back).toHaveBeenCalledTimes(1);
    expect(getOffline()).toMatchObject({ offline: false, savedAt: null, back: true });
    vi.advanceTimersByTime(4100);
    expect(getOffline().back).toBe(false);
  });
});

describe("sin conexión solo se consulta", () => {
  const db = {} as SupabaseClient;
  function setup() {
    let value = ["a"]; const load = vi.fn(async () => ["servidor"]); const save = vi.fn(async () => undefined);
    defineSpec("offline-test", { tables: ["t"], load, save });
    registerStore("offline-test", { hydrate: (v) => { value = v as string[]; }, reset: () => { value = []; } });
    setCtx({ db, clinicId: "c" });
    return { get: () => value, load, save };
  }
  it("un cambio se deshace y no se envía", () => {
    const t = setup(); setOffline(true);
    queueSave("offline-test", ["a"], ["a", "b"]);
    expect(t.save).not.toHaveBeenCalled();
    expect(t.get()).toEqual(["a"]);
  });
  it("no intenta recargar desde el servidor", async () => {
    const t = setup(); setOffline(true);
    await refresh("offline-test");
    expect(t.load).not.toHaveBeenCalled();
  });
  it("si la red falla al cargar pasa a sin conexión sin avisos de error", async () => {
    const t = setup(); t.load.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await refresh("offline-test");
    expect(getOffline().offline).toBe(true);
  });
  it("con conexión guarda como siempre", async () => {
    const t = setup();
    queueSave("offline-test", ["a"], ["a", "b"]);
    await new Promise((r) => setTimeout(r, 10));
    expect(t.save).toHaveBeenCalledTimes(1);
  });
});
