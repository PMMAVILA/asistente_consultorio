import { describe, expect, it } from "vitest";
import { ageOn, guardianError, isMinor, isMinorRecord } from "./age";

describe("edad por fecha de nacimiento", () => {
  it("cuenta años cumplidos, no días/365", () => {
    expect(ageOn("2008-12-12", "2026-12-12")).toBe(18); // cumple hoy
    expect(ageOn("2008-12-13", "2026-12-12")).toBe(17); // cumple mañana
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
    expect(ageOn("2000-02-29", "2026-03-01")).toBe(26);
    expect(ageOn("2026-12-12", "2026-12-12")).toBe(0);
  });
  it("fechas inválidas o futuras no dan edad", () => {
    expect(ageOn("", "2026-12-12")).toBeNull();
    expect(ageOn("2026-02-30", "2026-12-12")).toBeNull();
    expect(ageOn("2027-01-01", "2026-12-12")).toBeNull();
    expect(ageOn("12/12/2000", "2026-12-12")).toBeNull();
  });
  it("menor de edad es menos de 18; sin fecha válida no se considera menor", () => {
    expect(isMinor(17)).toBe(true);
    expect(isMinor(18)).toBe(false);
    expect(isMinor(null)).toBe(false);
    expect(isMinorRecord({ fnac: "2010-05-01" }, "2026-12-12")).toBe(true);
    expect(isMinorRecord({}, "2026-12-12")).toBe(false);
  });
  it("el apoderado exige DNI de 8 dígitos y nombres completos", () => {
    expect(guardianError({})).toMatch(/DNI.*y los nombres/);
    expect(guardianError({ apo_dni: "1234567", apo_nom: "Rosa Pérez" })).toBe("Falta el DNI del apoderado (8 dígitos)");
    expect(guardianError({ apo_dni: "12345678", apo_nom: "Rosa" })).toBe("Falta los nombres y apellidos completos del apoderado");
    expect(guardianError({ apo_dni: "12345678", apo_nom: "Rosa Pérez Díaz" })).toBe("");
  });
});
