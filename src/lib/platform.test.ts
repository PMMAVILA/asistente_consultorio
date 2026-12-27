import { describe, expect, it } from "vitest";
import type { License } from "./license";
import { type ClinicRow, bytesText, countByState, defaultExpiry, monthlyRevenue, platformError, slugOk, slugify, usageText } from "./platform";

const clinic = (e: Partial<License> | null): ClinicRow => ({
  id: Math.random().toString(), slug: "x", name: "X", created_at: "", license: null, domains: [], admins: [],
  usage: { users: 0, doctors: 0, sedes: 0, patients: 0, appts_30d: 0, storage_bytes: 0, last_activity: null },
  effective: e ? ({ state: "activa", plan_id: "pro", plan: "Pro", period: "mensual", expires_on: null, grace_days: 7, max_users: null, max_doctors: null, max_sedes: null, storage_mb: null, modules: [], ...e } as License) : null,
});

describe("panel de la plataforma", () => {
  it("identificador desde el nombre", () => {
    expect(slugify("Clínica Dental Sonrisa Ñuñoa")).toBe("clinica-dental-sonrisa-nunoa");
    expect(slugify("  --Dr. Pérez & Asoc.--  ")).toBe("dr-perez-asoc");
    expect(slugOk("ab")).toBe(false);
    expect(slugOk("dental-mavila")).toBe(true);
    expect(slugOk("Dental")).toBe(false);
  });

  it("ingreso mensual: mensual + anual/12, sin gratis, pago único ni vencidos", () => {
    const list = [
      clinic({ period: "mensual", price_pen: 150 }),
      clinic({ period: "anual", price_pen: 1200 }),
      clinic({ period: "permanente", price_pen: 5000 }),
      clinic({ period: "gratis", price_pen: 0 }),
      clinic({ period: "mensual", price_pen: 150, state: "vencida" }),
      clinic({ period: "mensual", price_pen: 99, state: "gracia" }),
    ];
    expect(monthlyRevenue(list)).toBe(349);
  });

  it("cuenta por estado (sin licencia = vencida)", () => {
    expect(countByState([clinic({}), clinic({ state: "suspendida" }), clinic(null)])).toEqual({ activa: 1, gracia: 0, vencida: 1, suspendida: 1 });
  });

  it("vencimiento sugerido", () => {
    expect(defaultExpiry("mensual", "2027-01-31")).toBe("2027-02-28");
    expect(defaultExpiry("mensual", "2027-12-15")).toBe("2028-01-15");
    expect(defaultExpiry("anual", "2028-02-29")).toBe("2029-02-28");
    expect(defaultExpiry("anual", "2027-03-15")).toBe("2028-03-15");
    expect(defaultExpiry("permanente", "2027-03-15")).toBeNull();
    expect(defaultExpiry("gratis", "2027-03-15")).toBeNull();
  });

  it("textos", () => {
    expect(usageText(3, null)).toBe("3 / ∞");
    expect(usageText(3, 5)).toBe("3 / 5");
    expect(bytesText(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(platformError("slug_usado")).toContain("ya lo usa");
    expect(platformError('duplicate key value violates unique constraint "clinic_domains_pkey"')).toContain("dominio");
  });
});
