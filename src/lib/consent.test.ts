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

import { consentFileName, isConsentFile } from "./consent";
describe("archivo del consentimiento firmado", () => {
  it("arma el nombre con paciente, fecha y extensión", () => {
    expect(consentFileName("Pedrito / Soto", "2026-12-12", "scan0001.JPG")).toBe("Consentimiento firmado - Pedrito Soto - 2026-12-12.jpg");
    expect(consentFileName("Ana Díaz", "2026-12-12", "sin-extension", 2)).toBe("Consentimiento firmado - Ana Díaz - 2026-12-12 (2).pdf");
  });
  it("lo reconoce por el nombre", () => {
    expect(isConsentFile("Consentimiento firmado - Ana - 2026-12-12.pdf")).toBe(true);
    expect(isConsentFile("radiografia.jpg")).toBe(false);
  });
});

import { consentRequired, hasSignedConsent } from "./consent";
describe("exigir consentimiento antes de atender", () => {
  it("solo exige en los servicios marcados", () => {
    const sv = [{ name: "Extracción", consent: true }, { name: "Limpieza" }, { name: "Blanqueamiento", consent: false }];
    expect(consentRequired(sv, "Extracción")).toBe(true);
    expect(consentRequired(sv, "Limpieza")).toBe(false);
    expect(consentRequired(sv, "Blanqueamiento")).toBe(false);
    expect(consentRequired(sv, "Otro")).toBe(false);
  });
  it("reconoce la copia firmada entre los archivos", () => {
    expect(hasSignedConsent(undefined)).toBe(false);
    expect(hasSignedConsent([{ n: "rx.jpg" }])).toBe(false);
    expect(hasSignedConsent([{ n: "rx.jpg" }, { n: "Consentimiento firmado - Ana - 2026-12-12.pdf" }])).toBe(true);
  });
});
