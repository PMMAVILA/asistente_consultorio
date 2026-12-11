import { describe, expect, it, vi } from "vitest";
import type { KV } from "../backend/offline";
import { EmitError, type PendingEmission, createPending } from "./pending-core";

const memKV = (): KV => { const d = new Map<string, unknown>(); return { get: async (k) => d.get(k), set: async (k, v) => { d.set(k, v); }, keys: async () => [...d.keys()], del: async (k) => { d.delete(k); }, clear: async () => d.clear() }; };
const e = (n: string, at: string): PendingEmission => ({ paymentNo: n, clinicId: "c", userId: "u", type: "03", customer: { docType: "0", docNo: "-", name: "X" }, items: [{ description: "Limpieza", qty: 1, unitPrice: 50 }], at });
const ok = { serie: "B001", numero: 1, accepted: true, description: "ok" };

describe("emisiones pendientes", () => {
  it("emite del más antiguo al más reciente y las quita al terminar", async () => {
    const order: string[] = [];
    const p = createPending({ kv: (() => { const s = memKV(); return () => s; })(), send: async (x) => { order.push(x.paymentNo); return ok; }, isNetworkError: () => false, online: () => true });
    await p.add(e("B", "2026-12-10T10:00:00Z")); await p.add(e("A", "2026-12-09T10:00:00Z"));
    await p.flush("c", "u");
    expect(order).toEqual(["A", "B"]);
    expect(await p.all()).toEqual([]);
  });
  it("sin internet no emite; un corte de red a mitad conserva el resto", async () => {
    const store = memKV();
    const send = vi.fn().mockResolvedValueOnce(ok).mockRejectedValueOnce(new Error("red"));
    let online = false;
    const p = createPending({ kv: () => store, send, isNetworkError: (x) => (x as Error).message === "red", online: () => online });
    for (const n of ["1", "2", "3"]) await p.add(e(n, `2026-12-0${n}T10:00:00Z`));
    await p.flush("c", "u");
    expect(send).not.toHaveBeenCalled();
    online = true;
    await p.flush("c", "u");
    expect((await p.all()).map((x) => x.paymentNo)).toEqual(["2", "3"]);
  });
  it("un rechazo queda marcado y no frena a los demás; reintentar quita la marca", async () => {
    const store = memKV();
    const send = vi.fn(async (x: PendingEmission) => { if (x.paymentNo === "1") throw new EmitError("RUC inválido", 400); return ok; });
    const p = createPending({ kv: () => store, send, isNetworkError: () => false, online: () => true });
    await p.add(e("1", "2026-12-01T10:00:00Z")); await p.add(e("2", "2026-12-02T10:00:00Z"));
    await p.flush("c", "u");
    const left = await p.all();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ paymentNo: "1", error: "RUC inválido" });
    await p.flush("c", "u"); // lo marcado no se vuelve a enviar solo
    expect(send).toHaveBeenCalledTimes(2);
    await p.retryFailed("c");
    expect((await p.all())[0].error).toBeUndefined();
  });
  it("si la cita ya tiene comprobante (409) se descarta sin error", async () => {
    const p = createPending({ kv: (() => { const s = memKV(); return () => s; })(), send: async () => { throw new EmitError("ya tiene", 409); }, isNetworkError: () => false, online: () => true });
    await p.add(e("1", "2026-12-01T10:00:00Z"));
    await p.flush("c", "u");
    expect(await p.all()).toEqual([]);
  });
});
