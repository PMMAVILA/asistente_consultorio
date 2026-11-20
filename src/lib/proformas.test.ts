import { describe, expect, it } from "vitest";
import { type Proforma, lineTotal, limpiar, planName, planTotal, proformaHtml, validateProforma } from "./proformas";

const base: Proforma = { id: "p", date: "2026-10-16", patient: "Ysulmira del Aguila de Zegarra", note: "", at: "t", plans: [{ id: "a", name: "Plan A", lines: [
  { id: "1", qty: 1, desc: "Prótesis total Superior", unit: 1200 }, { id: "2", qty: 8, desc: "Coronas metal porcelana", unit: 600 },
  { id: "3", qty: 2, desc: "Coronas metal porcelana con atache", unit: 700 }, { id: "4", qty: 1, desc: "Prótesis parcial removible inferior", unit: 1200 }] }] };

describe("proformas", () => {
  it("calcula los totales como la hoja de Word", () => {
    expect(base.plans[0].lines.map(lineTotal)).toEqual([1200, 4800, 1400, 1200]);
    expect(planTotal(base.plans[0])).toBe(8600);
    expect(lineTotal({ qty: 3, unit: 12.5 })).toBe(37.5);
  });
  it("nombra los planes A, B, C…", () => { expect([0, 1, 2].map(planName)).toEqual(["Plan A", "Plan B", "Plan C"]); });
  it("valida paciente, fecha, planes y filas", () => {
    expect(validateProforma(base)).toBe("");
    expect(validateProforma({ ...base, patient: "" })).toMatch(/paciente/);
    expect(validateProforma({ ...base, plans: [] })).toMatch(/plan/);
    expect(validateProforma({ ...base, plans: [{ id: "a", name: "Plan A", lines: [{ id: "1", qty: 0, desc: "Corona", unit: 100 }] }] })).toMatch(/cantidad/);
    expect(validateProforma({ ...base, plans: [{ id: "a", name: "Plan A", lines: [{ id: "1", qty: 1, desc: "", unit: 100 }] }] })).toMatch(/tratamiento/);
  });
  it("limpiar quita las filas vacías", () => {
    const p = limpiar({ ...base, plans: [{ id: "a", name: "Plan A", lines: [...base.plans[0].lines, { id: "x", qty: 0, desc: "", unit: 0 }] }] });
    expect(p.plans[0].lines).toHaveLength(4);
  });
  it("la hoja trae membrete, fecha, paciente, plan, filas y TOTAL, y escapa el texto", () => {
    const h = proformaHtml({ ...base, patient: "Ana <b>", note: "Pago en 2 cuotas" }, { clinic: "Dental Mavila", logo: "https://x/logo.png", address: "Calle Távara 482", phone: "965 838819" });
    expect(h).toContain("DIRECCIÓN: Calle Távara 482");
    expect(h).toContain("CELULAR: 965 838819");
    expect(h).toContain("Fecha: 16/10/2026");
    expect(h).toContain("PACIENTE: Ana &lt;b&gt;");
    expect(h).toContain("PLAN A");
    expect(h).toContain('<td class="p">8600</td>'.replace("8600", "8,600"));
    expect(h).toContain("Pago en 2 cuotas");
    expect(h).toContain('<img src="https://x/logo.png"');
  });
});
