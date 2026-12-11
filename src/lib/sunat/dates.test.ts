import { describe, expect, it } from "vitest";
import { emissionStamp } from "./dates";

const NOW = Date.parse("2026-12-11T15:00:00Z"); // 10:00 en Lima
describe("emissionStamp", () => {
  it("sin fecha original usa la de ahora (hora de Lima)", () => {
    expect(emissionStamp(NOW)).toEqual({ date: "2026-12-11", time: "10:00:00", deferred: false });
  });
  it("con fecha original de hace 2 días la conserva", () => {
    expect(emissionStamp(NOW, "2026-12-09T20:30:00Z")).toEqual({ date: "2026-12-09", time: "15:30:00", deferred: true });
  });
  it("pasados 3 días, o una fecha futura o inválida, usa la de ahora", () => {
    expect(emissionStamp(NOW, "2026-12-07T15:00:00Z").deferred).toBe(false);
    expect(emissionStamp(NOW, "2027-01-01T00:00:00Z").deferred).toBe(false);
    expect(emissionStamp(NOW, "basura").deferred).toBe(false);
  });
});
