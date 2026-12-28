import { describe, expect, it } from "vitest";
import { type License, daysLeft, isWritable, licenseErrorText, licenseNotice, moduleLicensed } from "./license";

const lic = (p: Partial<License> = {}): License => ({
  state: "activa", plan_id: "pro", plan: "Pro", period: "mensual", expires_on: "2027-01-31", grace_days: 7,
  max_users: 10, max_doctors: 5, max_sedes: 2, storage_mb: 10240, modules: ["Finanzas", "SUNAT"], ...p,
});

describe("licencia", () => {
  it("sin licencia cargada no limita nada", () => {
    expect(isWritable(null)).toBe(true);
    expect(moduleLicensed(null, "Inventario")).toBe(true);
    expect(licenseNotice(null, "2027-01-01")).toBeNull();
  });

  it("solo escribe activa o en gracia", () => {
    expect(isWritable(lic())).toBe(true);
    expect(isWritable(lic({ state: "gracia" }))).toBe(true);
    expect(isWritable(lic({ state: "vencida" }))).toBe(false);
    expect(isWritable(lic({ state: "suspendida" }))).toBe(false);
  });

  it("los módulos base van en todos los planes; los opcionales según el plan", () => {
    expect(moduleLicensed(lic(), "Agenda")).toBe(true);
    expect(moduleLicensed(lic(), "Configuración")).toBe(true);
    expect(moduleLicensed(lic(), "Finanzas")).toBe(true);
    expect(moduleLicensed(lic(), "Inventario")).toBe(false);
    expect(moduleLicensed(lic(), "Reportes")).toBe(false);
  });

  it("días restantes", () => {
    expect(daysLeft(lic(), "2027-01-24")).toBe(7);
    expect(daysLeft(lic(), "2027-02-02")).toBe(-2);
    expect(daysLeft(lic({ expires_on: null }), "2027-01-01")).toBeNull();
  });

  it("avisos de vencimiento", () => {
    expect(licenseNotice(lic(), "2027-01-01")).toBeNull();
    expect(licenseNotice(lic(), "2027-01-26")?.title).toBe("Tu licencia vence en 5 días");
    expect(licenseNotice(lic(), "2027-01-31")?.title).toBe("Tu licencia vence hoy");
    const g = licenseNotice(lic({ state: "gracia" }), "2027-02-03");
    expect(g?.level).toBe("error");
    expect(g?.sub).toContain("Quedan 4 días");
    expect(licenseNotice(lic({ state: "vencida" }), "2027-03-01")?.title).toContain("solo lectura");
    expect(licenseNotice(lic({ period: "permanente", expires_on: null }), "2030-01-01")).toBeNull();
  });

  it("traduce los errores de la base", () => {
    expect(licenseErrorText("licencia_vencida")).toContain("solo lectura");
    expect(licenseErrorText("limite_usuarios", "Tu plan permite 2 usuarios activos.")).toBe("Tu plan permite 2 usuarios activos.");
    expect(licenseErrorText("limite_sedes")).toContain("límite");
    expect(licenseErrorText('new row violates row-level security policy "licencia: limite de almacenamiento"')).toContain("almacenamiento");
    expect(licenseErrorText("otra cosa")).toBeNull();
  });
});
