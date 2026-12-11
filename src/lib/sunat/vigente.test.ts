import { describe, expect, it } from "vitest";
import { type EmittedDoc, vigente } from "./client";

const d = (serie: string, numero: number, doc_type: string, status = "aceptado", ref?: [string, number]): EmittedDoc => ({ serie, numero, doc_type, status, ref_serie: ref?.[0] ?? null, ref_numero: ref?.[1] ?? null });

describe("vigente", () => {
  it("sin comprobantes no hay vigente", () => expect(vigente([])).toBeUndefined());
  it("una boleta aceptada está vigente", () => expect(vigente([d("B001", 1, "03")])?.numero).toBe(1));
  it("una boleta rechazada no cuenta", () => expect(vigente([d("B001", 1, "03", "rechazado")])).toBeUndefined());
  it("una nota de crédito aceptada la anula", () => expect(vigente([d("B001", 1, "03"), d("BC01", 1, "07", "aceptado", ["B001", 1])])).toBeUndefined());
  it("una nota rechazada no la anula", () => expect(vigente([d("B001", 1, "03"), d("BC01", 1, "07", "rechazado", ["B001", 1])])?.serie).toBe("B001"));
  it("tras anular, la boleta nueva es la vigente", () => {
    expect(vigente([d("B001", 1, "03"), d("BC01", 1, "07", "aceptado", ["B001", 1]), d("B001", 2, "03")])?.numero).toBe(2);
  });
});
