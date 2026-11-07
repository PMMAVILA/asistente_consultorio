import { describe, expect, it } from "vitest";
import { canAccess } from "./perms";
import { isReadOnlyRole, isSafeAction } from "./readonly";

describe("perfil Contable", () => {
  it("solo ve Finanzas, Reportes e Inventario", () => {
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
