import { describe, expect, it } from "vitest";
import { statusKey, statusText } from "./agenda";

describe("estado mostrado de la cita", () => {
  it("atención terminada y sin cobrar se muestra «Por cobrar», no «En sala»", () => {
    expect(statusText({ st: "en-sala", t1: "2026-11-12T15:30:00Z" })).toBe("Por cobrar");
    expect(statusKey({ st: "en-sala", t1: "2026-11-12T15:30:00Z" })).toBe("por-cobrar");
  });
  it("sigue «En sala» mientras no termina, y los demás estados no cambian", () => {
    expect(statusText({ st: "en-sala" })).toBe("En sala");
    expect(statusText({ st: "atendida", t1: "x" })).toBe("Atendida");
    expect(statusText({ st: "confirmada" })).toBe("Confirmada");
  });
});
