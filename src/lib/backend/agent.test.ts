import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KV } from "./offline";

const memKV = (init: Record<string, unknown> = {}): KV & { data: Map<string, unknown> } => {
  const data = new Map(Object.entries(init));
  return { data, get: async (k) => data.get(k), set: async (k, v) => { data.set(k, v); }, keys: async () => [...data.keys()], del: async (k) => { data.delete(k); }, clear: async () => data.clear() };
};

/** Servidor del agente simulado: kv en memoria. */
function fakeAgent() {
  const kv = new Map<string, string>();
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input), "http://localhost:4010");
    if (u.pathname === "/agent/ping") return new Response("{}", { status: 200 });
    const k = u.searchParams.get("k");
    const m = init?.method ?? "GET";
    if (k === null) return m === "DELETE" ? (kv.clear(), new Response("{}")) : new Response(JSON.stringify([...kv.keys()]));
    if (m === "PUT") { kv.set(k, String(init!.body)); return new Response("{}"); }
    if (m === "DELETE") { kv.delete(k); return new Response("{}"); }
    return kv.has(k) ? new Response(kv.get(k)) : new Response("{}", { status: 404 });
  });
}

describe("withAgent", () => {
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("sin agente (otra dirección) usa el respaldo del navegador", async () => {
    vi.stubGlobal("window", {}); vi.stubGlobal("location", { hostname: "www.dentalmavila.app" });
    const { withAgent } = await import("./agent");
    const fb = memKV();
    await withAgent(() => fb)().set("a", 1);
    expect(fb.data.get("a")).toBe(1);
  });

  it("con agente guarda en su disco y pasa lo que tenía el navegador (cola incluida)", async () => {
    const f = fakeAgent();
    vi.stubGlobal("window", {}); vi.stubGlobal("location", { hostname: "localhost" }); vi.stubGlobal("fetch", f);
    const { withAgent } = await import("./agent");
    const fb = memKV({ "q:notes": [{ id: 1 }], "s:patients": [1, 2] });
    const kv = withAgent(() => fb)();
    expect(await kv.get("q:notes")).toEqual([{ id: 1 }]); // llegó al agente
    await kv.set("meta", { userId: "u" });
    expect((await kv.keys()).sort()).toEqual(["meta", "q:notes", "s:patients"]);
    expect(fb.data.size).toBe(0); // el navegador quedó vacío
    expect(await kv.get("no-existe")).toBeUndefined();
    await kv.del("meta");
    expect((await kv.keys()).includes("meta")).toBe(false);
  });

  it("si el agente no responde, cae al navegador", async () => {
    vi.stubGlobal("window", {}); vi.stubGlobal("location", { hostname: "localhost" }); vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("sin agente"); }));
    const { withAgent } = await import("./agent");
    const fb = memKV();
    await withAgent(() => fb)().set("x", 5);
    expect(fb.data.get("x")).toBe(5);
  });
});
