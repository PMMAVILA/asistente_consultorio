import { describe, expect, it } from "vitest";
import { parseSire, sireDate } from "./sire-compras";

const HEAD = "RUC|Apellidos y Nombres o Razón Social|Periodo|CAR SUNAT|Fecha de emisión|Fecha Vcto/Pago|Tipo CP/Doc.|Serie del CDP o Código de la dependencia Aduanera|Año|Nro CP o Doc. Nro Inicial (Rango)|Nro Final (Rango)|Tipo Doc Identidad|Nro Doc Identidad|Apellidos Nombres/ Razón Social|BI Gravado DG|IGV / IPM DG|BI Gravado DGNG|IGV / IPM DGNG|BI Gravado DNG|IGV / IPM DNG|Valor Adq. NG|ISC|ICBPER|Otros Trib/ Cargos|Total CP|Moneda|Tipo de Cambio";
const row = (o: Record<number, string>) => { const a = Array(27).fill(""); Object.entries(o).forEach(([k, v]) => (a[Number(k)] = v)); return a.join("|"); };
const F1 = row({ 0: "20123456789", 2: "202611", 3: "20100070970F00100000123".padEnd(27, "0"), 4: "05/11/2026", 6: "01", 7: "F001", 9: "000123", 11: "6", 12: "20100070970", 13: "DENTAL SUPPLY SAC", 14: "100.00", 15: "18.00", 24: "118.00", 25: "PEN" });
const NC = row({ 3: "X".repeat(27), 4: "06/11/2026", 6: "07", 7: "FC01", 9: "5", 12: "20100070970", 13: "DENTAL SUPPLY SAC", 24: "-10.00", 25: "PEN" });
const USD = row({ 3: "Y".repeat(27), 4: "07/11/2026", 6: "01", 7: "E001", 9: "9", 12: "20555555555", 13: "LAB USA", 14: "50", 24: "50", 25: "USD", 26: "3.8" });

describe("parseSire", () => {
  it("lee una factura con encabezado", () => {
    const r = parseSire([HEAD, F1].join("\n"), [], "2026-12-09");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ date: "2026-11-05", docType: "Factura", docNo: "F001-123", ruc: "20100070970", supplier: "DENTAL SUPPLY SAC", amount: 118, dup: false });
    expect(r.period).toBe("202611");
  });
  it("sin encabezado usa las posiciones oficiales", () => {
    expect(parseSire(F1, [], "2026-12-09").rows[0].amount).toBe(118);
  });
  it("omite notas de crédito y convierte dólares", () => {
    const r = parseSire([HEAD, F1, NC, USD].join("\n"), [], "2026-12-09");
    expect(r.skipped.map((s) => s.why).join()).toMatch(/Nota de crédito/);
    expect(r.rows.find((x) => x.docNo === "E001-9")?.amount).toBe(190);
  });
  it("marca duplicados por CAR, por comprobante y dentro del archivo", () => {
    expect(parseSire(F1, [{ ruc: "20100070970", docNo: "F001-000123" }], "2026-12-09").rows[0].dup).toBe(true);
    expect(parseSire(F1, [{ car: "20100070970F00100000123".padEnd(27, "0") }], "2026-12-09").rows[0].dup).toBe(true);
    expect(parseSire([F1, F1].join("\n"), [], "2026-12-09").rows.map((x) => x.dup)).toEqual([false, true]);
    expect(parseSire(F1, [{ ruc: "20100070970", docNo: "F001-123", voided: true }], "2026-12-09").rows[0].dup).toBe(false);
  });
  it("rechaza archivos que no son la propuesta", () => {
    expect(parseSire("a,b,c\n1,2,3", [], "2026-12-09").errors[0]).toMatch(/No reconozco/);
  });
  it("fechas", () => { expect(sireDate("5/1/2026")).toBe("2026-01-05"); expect(sireDate("2026-02-30")).toBe(""); });
});
