import { describe, expect, it } from "vitest";
import { conciliar, parseSireVentas } from "./sire-ventas";

const row = (o: Record<number, string>) => { const a = Array(38).fill(""); Object.entries(o).forEach(([k, v]) => (a[Number(k)] = v)); return a.join("|"); };
const B1 = row({ 2: "202611", 3: "C".repeat(29), 4: "05/11/2026", 6: "03", 7: "B001", 8: "10", 12: "ANA PEREZ", 25: "100.00", 26: "PEN" });
const B2 = row({ 2: "202611", 3: "D".repeat(29), 4: "05/11/2026", 6: "03", 7: "B001", 8: "11", 12: "LUIS", 25: "50.00", 26: "PEN" });
const NC = row({ 2: "202611", 3: "E".repeat(29), 4: "06/11/2026", 6: "07", 7: "BC01", 8: "1", 12: "ANA PEREZ", 25: "-20.00", 26: "PEN" });

describe("RVIE", () => {
  it("lee la propuesta por posición oficial", () => {
    const r = parseSireVentas([B1, B2, NC].join("\n"), "2026-12-09");
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toMatchObject({ date: "2026-11-05", docNo: "B001-10", cliente: "ANA PEREZ", total: 100 });
    expect(r.period).toBe("202611");
  });
  it("rechaza lo que no es la propuesta", () => { expect(parseSireVentas("a|b", "2026-12-09").errors[0]).toMatch(/No reconozco/); });
  it("concilia por día, restando notas de crédito y sin contar cobros anulados", () => {
    const r = parseSireVentas([B1, B2, NC].join("\n"), "2026-12-09");
    const pays = [{ at: "2026-11-05T15:00:00Z", amount: 150 }, { at: "2026-11-05T16:00:00Z", amount: 30, voided: true }, { at: "2026-11-07T15:00:00Z", amount: 80 }, { at: "2026-10-30T15:00:00Z", amount: 999 }];
    const c = conciliar(r.rows, pays, (at) => at.slice(0, 10), r.period);
    expect(c.days.map((x) => [x.date, x.sire, x.plataforma, x.diff])).toEqual([["2026-11-05", 150, 150, 0], ["2026-11-06", -20, 0, 20], ["2026-11-07", 0, 80, 80]]);
    expect(c).toMatchObject({ sire: 130, plataforma: 230, diff: 100 });
  });
});
