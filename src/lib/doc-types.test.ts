import { describe, expect, it } from "vitest";
import { docError, docLabel, docTypeOf, normalizeDoc } from "./doc-types";

describe("tipos de documento", () => {
  it("exige elegir el tipo", () => {
    expect(docError(undefined, "12345678")).toBe("Elige el tipo de documento");
    expect(docError("", "12345678")).toBe("Elige el tipo de documento");
    expect(docError("9", "12345678")).toBe("Elige el tipo de documento");
  });
  it("valida cada tipo", () => {
    expect(docError("1", "12345678")).toBe("");
    expect(docError("1", "1234567")).toMatch(/8 dígitos/);
    expect(docError("4", "001234567")).toBe("");
    expect(docError("4", "1234")).toMatch(/carné/);
    expect(docError("7", "ab123456")).toBe("");
    expect(docError("7", "12345")).toMatch(/pasaporte/);
  });
  it("normaliza lo escrito según el tipo", () => {
    expect(normalizeDoc("1", "12a3 4567-89")).toBe("12345678");
    expect(normalizeDoc("7", "ab-12 3456 789 0123")).toBe("AB1234567890");
  });
  it("los registros antiguos con 8 dígitos cuentan como DNI", () => {
    expect(docTypeOf({ dni: "45821367" })).toBe("1");
    expect(docTypeOf({ dni: "" })).toBeUndefined();
    expect(docTypeOf({ dni: "X1234567", docType: "4" })).toBe("4");
    expect(docLabel("4")).toBe("Carné de extranjería");
  });
});
