import { describe, expect, it } from "vitest";
import { canAccess } from "./perms";
import { isReadOnlyRole, isSafeAction } from "./readonly";

describe("perfil Contable", () => {
  it("por defecto solo ve Finanzas, Reportes e Inventario; la matriz le suma más", () => {
    expect(canAccess([["Agenda", 1, 1, 1, 1]], "Contable", "Agenda")).toBe(true);
    expect(canAccess([["Finanzas", 1, 0, 0, 0]], "Contable", "Finanzas")).toBe(false);
    expect(canAccess([["Configuración", 1, 0, 0, 1]], "Contable", "Configuración")).toBe(false);
    for (const m of ["Finanzas", "Reportes", "Inventario"]) expect(canAccess([], "Contable", m)).toBe(true);
    for (const m of ["Agenda", "Pacientes", "Planes de tratamiento", "Configuración", "Servicios", "Mensajes y campañas"]) expect(canAccess([], "Contable", m)).toBe(false);
  });
  it("es solo lectura y deja exportar", () => {
    expect(isReadOnlyRole("Contable")).toBe(true);
    expect(isReadOnlyRole("Asistente")).toBe(false);
    expect(isSafeAction("Descargar Excel")).toBe(true);
    expect(isSafeAction("Anular egreso")).toBe(false);
  });
});
