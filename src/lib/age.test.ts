import { describe, expect, it } from "vitest";
import { ageOn, boletaCustomer, guardianError, isMinor, isMinorRecord } from "./age";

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
    expect(isMinorRecord({ edad: "9" }, "2026-12-12")).toBe(true); // sin fecha vale la edad escrita a mano
    expect(isMinorRecord({ fnac: "1990-01-01", edad: "9" }, "2026-12-12")).toBe(false); // la fecha manda
  });
  it("el apoderado exige DNI de 8 dígitos y nombres completos", () => {
    expect(guardianError({})).toMatch(/tipo y número de documento.*y los nombres/);
    expect(guardianError({ apo_tipo: "1", apo_dni: "1234567", apo_nom: "Rosa Pérez" })).toBe("Falta el documento del apoderado (el DNI debe tener 8 dígitos)");
    expect(guardianError({ apo_tipo: "1", apo_dni: "12345678", apo_nom: "Rosa" })).toBe("Falta los nombres y apellidos completos del apoderado");
    expect(guardianError({ apo_dni: "12345678", apo_nom: "Rosa Pérez" })).toMatch(/tipo y número de documento/); // sin tipo no vale
    expect(guardianError({ apo_tipo: "1", apo_dni: "12345678", apo_nom: "Rosa Pérez Díaz" })).toBe("");
    expect(guardianError({ apo_tipo: "7", apo_dni: "AB123456", apo_nom: "Rosa Pérez" })).toBe(""); // pasaporte
  });
  it("la boleta de un menor sale con el DNI y los nombres del apoderado", () => {
    const manual = { docType: "0", docNo: "-", name: "CLIENTES VARIOS" };
    expect(boletaCustomer(undefined, manual)).toEqual({ customer: manual, error: "" });
    expect(boletaCustomer({ tipo: "1", dni: "12345678", name: "  Rosa  Pérez Díaz " }, manual)).toEqual({ customer: { docType: "1", docNo: "12345678", name: "Rosa Pérez Díaz" }, error: "" });
    expect(boletaCustomer({ tipo: "4", dni: "001234567", name: "Rosa Pérez" }, manual).customer).toMatchObject({ docType: "4", docNo: "001234567" }); // carné de extranjería
    expect(boletaCustomer({ tipo: "1", dni: "", name: "Rosa Pérez" }, manual).error).toMatch(/documento del apoderado/);
  });
});

import { docLine, guardianLine } from "./age";
describe("documento y apoderado en textos", () => {
  it("docLine usa el tipo, lo infiere por 8 dígitos o avisa", () => {
    expect(docLine({ dni: "12345678", docType: "1" })).toBe("DNI 12345678");
    expect(docLine({ dni: "12345678" })).toBe("DNI 12345678");
    expect(docLine({ dni: "X1234567", docType: "7" })).toBe("Pasaporte X1234567");
    expect(docLine({ dni: "X1234567" })).toBe("Documento X1234567");
    expect(docLine({ dni: "" })).toBe("sin documento");
  });
  it("guardianLine solo aparece en menores", () => {
    const v = { fnac: "2016-05-05", apo_tipo: "1", apo_dni: "45678912", apo_nom: "Rosa Soto Pérez" };
    expect(guardianLine(v, "2026-12-12")).toBe("Apoderado: Rosa Soto Pérez (DNI 45678912)");
    expect(guardianLine({ fnac: "2016-05-05" }, "2026-12-12")).toBe("Apoderado: falta registrarlo");
    expect(guardianLine({ ...v, fnac: "1990-01-01" }, "2026-12-12")).toBe("");
    expect(guardianLine(undefined, "2026-12-12")).toBe("");
  });
});
