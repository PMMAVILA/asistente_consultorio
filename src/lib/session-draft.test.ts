import { describe, expect, it } from "vitest";
import { composeProcedure, emptyDraft, isEmptyDraft } from "./session-draft";

describe("procedimiento de la sesión", () => {
  it("suma lo automático y las notas del médico en un solo texto", () => {
    const d = { ...emptyDraft(), lines: [{ itemId: "a", name: "Profilaxis adulto", no: 1, total: 1 }, { itemId: "b", name: "Endodoncia", no: 2, total: 3 }], notes: { b: { name: "Endodoncia", text: "Conductometría 18 mm" }, c: { name: "Resina", text: "Control en 15 días" } }, materials: ["Anestesia ×1 unid."], general: "Paciente tolera bien" };
    expect(composeProcedure(d)).toBe([
      "• Profilaxis adulto · sesión 1 de 1",
      "• Endodoncia · sesión 2 de 3: Conductometría 18 mm",
      "• Resina: Control en 15 días",
      "Materiales: Anestesia ×1 unid.",
      "Notas del médico: Paciente tolera bien",
    ].join("\n"));
  });
  it("sin nada no hay borrador", () => {
    expect(isEmptyDraft(undefined)).toBe(true);
    expect(isEmptyDraft(emptyDraft())).toBe(true);
    expect(isEmptyDraft({ ...emptyDraft(), notes: { a: { name: "x", text: "  " } } })).toBe(true);
    expect(composeProcedure(undefined)).toBe("");
  });
});
