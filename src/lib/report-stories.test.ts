import { describe, expect, it } from "vitest";
import { REPORT_GROUPS, REPORT_META, searchReports } from "./report-catalog";
import { change, previousRange, soles, storyOf } from "./report-stories";
import type { Report, Summary } from "./reports";

const sum: Summary = { attended: 10, noShowPct: 10, income: 1000, total: 20 };
const ctx = { periodLabel: "diciembre 2026", summary: sum };
const rep = (id: string, columns: string[], rows: (string | number)[][], total?: (string | number)[]): Report => ({ id, title: id, sub: "", summary: { columns, rows, total }, detail: { title: "d", table: { columns: [], rows: [] } } });

describe("change / soles", () => {
  it("compara con el periodo anterior", () => {
    expect(change(120, 100)).toEqual({ text: "↑ 20% frente al periodo anterior", good: true });
    expect(change(80, 100, "mes anterior")).toEqual({ text: "↓ 20% frente al mes anterior", good: false });
    expect(change(80, 100, "x", false)?.good).toBe(true);
    expect(change(5, undefined)).toBeUndefined();
    expect(change(0, 0)).toBeUndefined();
  });
  it("formatea soles", () => { expect(soles(1234.5)).toBe("S/ 1,235"); expect(soles(45.5)).toBe("S/ 45.50"); });
});

describe("storyOf", () => {
  it("ingresos: titular, concentración y gráfico", () => {
    const r = rep("ing", ["Servicio", "Código", "Cobros", "Monto (S/)", "%"], [["Ortodoncia", "S1", 4, 800, 80], ["Limpieza", "S2", 6, 200, 20]], ["Total", "", 10, 1000, 100]);
    const s = storyOf(r, { ...ctx, prev: { ...sum, income: 800 }, prevLabel: "mes anterior" });
    expect(s.headline).toContain("S/ 1,000");
    expect(s.headline).toContain("Ortodoncia");
    expect(s.kpis[0].delta?.text).toContain("↑ 25%");
    expect(s.tips.some((t) => t.text.includes("Más de la mitad"))).toBe(true);
    expect(s.charts[0]).toMatchObject({ kind: "bars" });
  });
  it("cuentas por cobrar: avisa de la deuda de más de 90 días", () => {
    const r = rep("cxc", ["Paciente", "DNI", "Cel", "N", "Saldo", "a", "b", "c", "d"], [["Ana", "1", "9", 1, 500, 0, 0, 100, 400]], ["Total", "", "", 1, 500, 0, 0, 100, 400]);
    const s = storyOf(r, ctx);
    expect(s.tips[0].tone).toBe("bad");
    expect(s.charts[0]).toMatchObject({ kind: "segments" });
  });
  it("resultado: avisa si no hay egresos registrados", () => {
    const r = rep("res", ["Periodo", "Ingresos", "Egresos", "Resultado"], [["dic", 1000, 0, 1000]], ["Total", 1000, 0, 1000]);
    expect(storyOf(r, ctx).tips[0].text).toContain("No hay egresos");
  });
  it("sin datos devuelve un mensaje y ningún gráfico", () => {
    const s = storyOf(rep("ing", ["a"], []), ctx);
    expect(s.charts).toEqual([]);
    expect(s.headline).toContain("diciembre 2026");
    expect(s.tips.length).toBeGreaterThan(0);
  });
  it("ocupación: detecta doctor saturado y capacidad libre", () => {
    const r = rep("ocu", ["Doctor", "Citas", "T", "Cap", "%"], [["Dra. A", 40, 90, 100, 90], ["Dr. B", 5, 20, 100, 20]]);
    const s = storyOf(r, ctx);
    expect(s.tips.map((t) => t.text).join(" ")).toContain("Dra. A");
    expect(s.charts[0]).toMatchObject({ kind: "meters" });
  });
  it("todos los reportes tienen catálogo y historia definida", () => {
    for (const id of REPORT_GROUPS.flatMap((g) => g.ids)) {
      expect(REPORT_META[id]).toBeTruthy();
      const s = storyOf(rep(id, [], []), ctx);
      expect(s.headline.length).toBeGreaterThan(0);
    }
  });
});

describe("previousRange", () => {
  const range = { from: "2026-12-01", to: "2026-12-11" };
  it("mes: el mismo tramo del mes anterior", () => expect(previousRange("2026-12-11", 1, range)).toEqual({ range: { from: "2026-11-01", to: "2026-11-11" }, label: "mes anterior" }));
  it("mes de 31 días contra uno de 30", () => expect(previousRange("2026-12-31", 1, { from: "2026-12-01", to: "2026-12-31" }).range.to).toBe("2026-11-30"));
  it("enero compara con diciembre del año anterior", () => expect(previousRange("2027-01-10", 1, { from: "2027-01-01", to: "2027-01-10" }).range).toEqual({ from: "2026-12-01", to: "2026-12-10" }));
  it("año: el mismo tramo del año anterior", () => expect(previousRange("2026-12-11", 2, { from: "2026-01-01", to: "2026-12-11" }).range).toEqual({ from: "2025-01-01", to: "2025-12-11" }));
  it("semana: los 7 días anteriores", () => expect(previousRange("2026-12-11", 0, { from: "2026-12-05", to: "2026-12-11" }).range).toEqual({ from: "2026-11-28", to: "2026-12-04" }));
  it("rango personalizado: el tramo anterior de igual duración", () => expect(previousRange("2026-12-11", 3, { from: "2026-12-05", to: "2026-12-11" }).range).toEqual({ from: "2026-11-28", to: "2026-12-04" }));
});

describe("searchReports", () => {
  const all = Object.keys(REPORT_META).map((id) => ({ id, title: id === "cxc" ? "Detalles de cuentas por cobrar" : id }));
  it("sin texto devuelve todo", () => expect(searchReports(all, "  ")).toHaveLength(all.length));
  it("busca por palabras clave sin importar tildes", () => expect(searchReports(all, "deudas").map((r) => r.id)).toContain("cxc"));
  it("busca por tema y por título", () => { expect(searchReports(all, "pacientes").length).toBeGreaterThan(1); expect(searchReports(all, "COBRAR").map((r) => r.id)).toContain("cxc"); });
  it("sin coincidencias devuelve vacío", () => expect(searchReports(all, "zzzz")).toEqual([]));
});
