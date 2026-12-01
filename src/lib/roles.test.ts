import { describe, expect, it } from "vitest";
import { canAccess } from "./perms";
import { hasRole, isReadOnlyUser, normalizeRoles, principalRole, rolesLabel, rolesOf } from "./roles";

const owner = { rol: "Administrador" as const, roles: ["Administrador", "Doctor"] as ("Administrador" | "Doctor")[] };
describe("perfiles múltiples", () => {
  it("el principal es el de más alcance y se listan todos en orden", () => {
    expect(principalRole(["Doctor", "Administrador"])).toBe("Administrador");
    expect(principalRole(["Contable", "Asistente"])).toBe("Asistente");
    expect(normalizeRoles(["Contable", "Doctor", "Administrador"])).toEqual(["Administrador", "Doctor", "Contable"]);
    expect(rolesOf(owner)).toEqual(["Administrador", "Doctor"]);
    expect(rolesOf({ rol: "Asistente" })).toEqual(["Asistente"]);
    expect(rolesOf(null)).toEqual([]);
    expect(rolesLabel(owner)).toBe("Administrador + Doctor");
  });
  it("hasRole mira todos los perfiles", () => {
    expect(hasRole(owner, "Doctor")).toBe(true);
    expect(hasRole(owner, "Asistente")).toBe(false);
    expect(hasRole({ rol: "Asistente" }, "Administrador")).toBe(false);
  });
  it("solo lectura únicamente si Contable es el único perfil", () => {
    expect(isReadOnlyUser({ rol: "Contable" })).toBe(true);
    expect(isReadOnlyUser({ rol: "Asistente", roles: ["Asistente", "Contable"] })).toBe(false);
    expect(isReadOnlyUser(owner)).toBe(false);
  });
  it("el acceso es la unión de los perfiles", () => {
    const perms: [string, 0 | 1, 0 | 1, 0 | 1, (0 | 1)?][] = [["Agenda", 1, 1, 1, 0], ["Finanzas", 1, 0, 0, 1], ["Planes de tratamiento", 1, 1, 0, 0]];
    expect(canAccess(perms, ["Asistente"], "Finanzas")).toBe(false);
    expect(canAccess(perms, ["Asistente", "Contable"], "Finanzas")).toBe(true);
    expect(canAccess(perms, ["Doctor"], "Planes de tratamiento")).toBe(true);
    expect(canAccess(perms, ["Administrador", "Doctor"], "Configuración")).toBe(true);
    expect(canAccess(perms, [], "Agenda")).toBe(false);
    expect(canAccess(perms, "Doctor", "Agenda")).toBe(true);
  });
});
