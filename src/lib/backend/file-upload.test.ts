import { beforeEach, describe, expect, it, vi } from "vitest";

const kvData = new Map<string, unknown>();
const blobs = new Map<string, Blob>();
const upload = vi.fn();
let agent = true;
let offline = false;

vi.mock("./client", () => ({ getClient: () => ({ storage: { from: () => ({ upload }) } }) }));
vi.mock("./agent", () => ({
  agentReady: async () => agent,
  agentBlobPut: async (p: string, b: Blob) => { if (!agent) return false; blobs.set(p, b); return true; },
  agentBlobGet: async (p: string) => blobs.get(p) ?? null,
}));
vi.mock("./offline", () => ({
  defaultKV: () => ({ get: async (k: string) => kvData.get(k), set: async (k: string, v: unknown) => { kvData.set(k, v); }, keys: async () => [...kvData.keys()], del: async (k: string) => { kvData.delete(k); }, clear: async () => kvData.clear() }),
  isNetworkError: (e: unknown) => /failed to fetch/i.test((e as { message?: string }).message ?? ""),
  isOffline: () => offline,
}));

describe("archivos subidos sin internet", () => {
  beforeEach(() => { kvData.clear(); blobs.clear(); upload.mockReset(); agent = true; offline = false; vi.resetModules(); });

  it("sin agente no se puede subir sin internet", async () => {
    agent = false;
    const { queueUpload } = await import("./file-upload");
    expect(await queueUpload("c/1/2-rx.png", new Blob(["x"]), "image/png")).toMatch(/agente/);
    expect(kvData.size).toBe(0);
  });

  it("queda en el equipo y se sube al volver la conexión; la copia local se conserva", async () => {
    const { queueUpload, flushUploads } = await import("./file-upload");
    expect(await queueUpload("c/1/2-rx.png", new Blob(["x"]), "image/png")).toBeNull();
    expect([...kvData.keys()]).toEqual(["f:c/1/2-rx.png"]);
    offline = true;
    await flushUploads();
    expect(upload).not.toHaveBeenCalled(); // sin internet no intenta
    offline = false;
    upload.mockResolvedValue({ error: null });
    await flushUploads();
    expect(upload).toHaveBeenCalledWith("c/1/2-rx.png", expect.any(Blob), expect.objectContaining({ upsert: false, contentType: "image/png" }));
    expect(kvData.size).toBe(0);
    expect(blobs.has("c/1/2-rx.png")).toBe(true);
  });

  it("si se cae la red a mitad queda pendiente; si ya existe en el servidor se da por subido", async () => {
    const { queueUpload, flushUploads } = await import("./file-upload");
    await queueUpload("a", new Blob(["1"]), "image/png");
    await queueUpload("b", new Blob(["2"]), "image/png");
    upload.mockResolvedValueOnce({ error: { message: "Failed to fetch" } });
    await flushUploads();
    expect(upload).toHaveBeenCalledTimes(1); // se detuvo
    expect(kvData.size).toBe(2);
    upload.mockReset();
    upload.mockResolvedValueOnce({ error: { message: "The resource already exists" } }).mockResolvedValueOnce({ error: null });
    await flushUploads();
    expect(kvData.size).toBe(0);
  });
});
