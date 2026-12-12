import { describe, expect, it } from "vitest";
import { consentHtml } from "./consent";

const base = { clinic: "Clínica Sonrisa", patient: { name: "Pedrito Soto", doc: "DNI 12345678", age: 9 }, treatments: ["Resina pieza 16"], date: "12 dic 2026" };
describe("consentimiento informado", () => {
  it("en un adulto firma el paciente", () => {
    const h = consentHtml({ ...base, patient: { ...base.patient, age: 30 } });
    expect(h).toContain("Paciente: Pedrito Soto");
    expect(h).not.toContain("Apoderado");
    expect(h).toContain("<li>Resina pieza 16</li>");
  });
  it("en un menor firma el apoderado y figuran sus datos", () => {
    const h = consentHtml({ ...base, guardian: { name: "Rosa Soto Pérez", doc: "DNI 45678912" } });
    expect(h).toContain("Apoderado: Rosa Soto Pérez");
    expect(h).toContain("apoderado de Pedrito Soto");
    expect(h).not.toContain("Paciente: Pedrito Soto<br>");
  });
  it("escapa HTML y deja líneas en blanco sin tratamientos", () => {
    const h = consentHtml({ ...base, patient: { name: "<b>X</b> Y", doc: "DNI 1", age: null }, treatments: [] });
    expect(h).not.toContain("<b>X</b>");
    expect(h).toContain('class="blank"');
  });
});
