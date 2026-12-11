import { describe, expect, it } from "vitest";
import { NAV, navTree } from "./nav";

const labels = (t: ReturnType<typeof navTree>) => t.map((n) => (n.kind === "link" ? n.item.label : `${n.label}[${n.children.map((c) => c.label).join(",")}]`));

describe("navTree", () => {
  it("agrupa las opciones relacionadas y deja las demás sueltas", () => {
    expect(labels(navTree(NAV))).toEqual(["Inicio", "Agenda", "Pacientes", "Tratamientos[Planes de tratamiento,Proformas]", "Inventario[Existencias,Kardex]", "Finanzas[Ingresos,Egresos]", "Servicios", "Mensajes y campañas", "Reportes", "Configuración"]);
  });
  it("cada enlace aparece una sola vez", () => {
    const hrefs = navTree(NAV).flatMap((n) => (n.kind === "link" ? [n.item.href] : n.children.map((c) => c.item.href)));
    expect(hrefs.sort()).toEqual(NAV.map((n) => n.href).sort());
  });
  it("sin permiso a ninguna opción del grupo, el grupo no aparece", () => {
    const sin = NAV.filter((n) => n.module !== "Finanzas");
    expect(labels(navTree(sin)).some((l) => l.startsWith("Finanzas"))).toBe(false);
  });
  it("con una sola opción permitida, el grupo la muestra sola", () => {
    const solo = NAV.filter((n) => n.label !== "Kardex");
    expect(labels(navTree(solo))).toContain("Inventario[Existencias]");
  });
});
