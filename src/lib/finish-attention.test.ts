import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
vi.stubGlobal("window", { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true });
vi.stubGlobal("localStorage", (window as unknown as { localStorage: Storage }).localStorage);

const base = { date: "2026-11-12", doc: 1, slot: 40, dur: 4, p: "Rene Llanos", s: "Profilaxis adulto" };

describe("la agenda solo controla la disponibilidad", () => {
  beforeEach(() => mem.clear());
  it("finalizar la atención deja la cita atendida, sin depender del cobro", async () => {
    const { agendaStore } = await import("./agenda-store");
    const { finishAttention } = await import("./agenda-actions");
    agendaStore.set({ nid: 0, appts: [{ id: 1, st: "en-sala", t0: new Date().toISOString(), ...base }] });
    finishAttention(agendaStore.get().appts[0]);
    const a = agendaStore.get().appts[0];
    expect(a.st).toBe("atendida");
    expect(a.t1).toBeTruthy();
  });
  it("cobrar durante la atención no la cierra; cobrar una cita sin iniciar sí la da por atendida", async () => {
    const { agendaStore } = await import("./agenda-store");
    const { chargeSession } = await import("./agenda-actions");
    const { plansStore, addItems } = await import("./clinical");
    const item = { id: "it1", name: "Profilaxis adulto", total: 1, done: 0, price: 100, paid: 0, at: "2026-11-12" };
    plansStore.set({ 7: addItems(undefined, [item]) });
    agendaStore.set({ nid: 0, appts: [{ id: 1, st: "en-sala", t0: new Date().toISOString(), ...base }, { id: 2, st: "confirmada", ...base, slot: 50 }] });
    chargeSession(agendaStore.get().appts[0], [{ concept: "Profilaxis adulto", amount: 50, planItem: "it1" }], "Efectivo", 7);
    chargeSession(agendaStore.get().appts[1], [{ concept: "Profilaxis adulto", amount: 50, planItem: "it1" }], "Efectivo", 7);
    expect(agendaStore.get().appts.map((a) => a.st)).toEqual(["en-sala", "atendida"]);
    const { sessionDraftStore, composeProcedure } = await import("./session-draft");
    expect(composeProcedure(sessionDraftStore.get()[7])).toBe("• Profilaxis adulto · sesión 1 de 1");
  });
});
