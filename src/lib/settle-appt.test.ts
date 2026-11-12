import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
vi.stubGlobal("window", { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true });
vi.stubGlobal("localStorage", (window as unknown as { localStorage: Storage }).localStorage);

describe("cobro cierra la cita con atención terminada", () => {
  beforeEach(() => mem.clear());
  it("pasa de en-sala a atendida solo si terminó", async () => {
    const { agendaStore } = await import("./agenda-store");
    const { patientsStore } = await import("./patients");
    const { settleFinishedAppts } = await import("./settle-appt");
    patientsStore.set([{ id: 7, name: "Rene Llanos", dni: "1", phone: "", alerts: [] }]);
    const base = { date: "2026-11-12", doc: 1, slot: 40, dur: 4, s: "Profilaxis adulto", st: "en-sala" as const };
    agendaStore.set({ nid: 0, appts: [{ id: 1, p: "RENE LLANOS", t0: "a", t1: "b", ...base }, { id: 2, p: "RENE LLANOS", t0: "a", ...base, slot: 50 }, { id: 3, p: "Otra Persona", t0: "a", t1: "b", ...base, slot: 60 }] });
    expect(settleFinishedAppts(7)).toBe(1);
    const st = Object.fromEntries(agendaStore.get().appts.map((a) => [a.id, a.st]));
    expect(st).toEqual({ 1: "atendida", 2: "en-sala", 3: "en-sala" });
  });
});
