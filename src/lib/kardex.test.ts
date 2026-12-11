import { describe, expect, it } from "vitest";
import { type KardexMove, inPeriod, registroHtml, registroSunat, replay, valorizado, withKardex } from "./kardex";
import { docDeCompra, opDeMotivo, unidadSunat } from "./sunat-inventario";
import { emptyMod } from "./mod";

const mv = (invId: string, at: string, delta: number, motivo: string, cost?: number): KardexMove => ({ id: at + invId + delta, invId, at, delta, motivo, ...(cost ? { cost } : {}) });

describe("kardex valorizado (promedio ponderado)", () => {
  it("el costo promedio se recalcula con cada entrada y las salidas salen al promedio", () => {
    const moves = [mv("a", "2026-11-01T10:00:00Z", 10, "Compra", 5), mv("a", "2026-11-05T10:00:00Z", 10, "Compra", 7), mv("a", "2026-11-06T10:00:00Z", -4, "Consumo")];
    const rows = replay({ id: "a", qty: 16, cost: 7 }, moves);
    expect(rows).toHaveLength(3);
    expect(rows[0].saldo).toEqual({ q: 10, cu: 5, total: 50 });
    expect(rows[1].saldo).toEqual({ q: 20, cu: 6, total: 120 });   // (10×5 + 10×7) / 20
    expect(rows[2].salida).toEqual({ q: 4, cu: 6, total: 24 });
    expect(rows[2].saldo).toEqual({ q: 16, cu: 6, total: 96 });
  });
  it("lo que había antes del kardex (o cambios no registrados) aparece como saldo inicial y el saldo final cuadra con el stock", () => {
    const rows = replay({ id: "a", qty: 25, cost: 4 }, [mv("a", "2026-11-05T10:00:00Z", 10, "Compra", 6), mv("a", "2026-11-06T10:00:00Z", -5, "Consumo")]);
    expect(rows[0]).toMatchObject({ inicial: true, motivo: "Saldo inicial" });
    expect(rows[0].saldo.q).toBe(20);
    expect(rows.at(-1)!.saldo.q).toBe(25);
  });
  it("sin movimientos y con stock: un solo saldo inicial valorizado al costo del producto", () => {
    const rows = replay({ id: "a", qty: 8, cost: 2.5 }, []);
    expect(rows).toHaveLength(1);
    expect(rows[0].saldo).toEqual({ q: 8, cu: 2.5, total: 20 });
    expect(replay({ id: "a", qty: 0 }, [])).toEqual([]);
  });
  it("filtra por periodo con saldo anterior y totales", () => {
    const rows = replay({ id: "a", qty: 16, cost: 7 }, [mv("a", "2026-10-20T10:00:00Z", 10, "Compra", 5), mv("a", "2026-11-05T10:00:00Z", 10, "Compra", 7), mv("a", "2026-11-06T10:00:00Z", -4, "Consumo")]);
    const p = inPeriod(rows, "2026-11-01", "2026-11-30");
    expect(p.anterior).toEqual({ q: 10, cu: 5, total: 50 });
    expect(p.rows).toHaveLength(2);
    expect(p.entradas).toEqual({ q: 10, total: 70 });
    expect(p.salidas.q).toBe(4);
    expect(p.final!.q).toBe(16);
  });
  it("withKardex registra la diferencia de stock con su motivo y el costo de la entrada", () => {
    const prev = { ...emptyMod(), inv: [{ id: "a", n: "Resina", u: "g", qty: 5, min: 1, venc: "", code: "MAT-001" }, { id: "b", n: "Guantes", u: "cajas", qty: 3, min: 1, venc: "" }] };
    const next = { ...prev, inv: [{ ...prev.inv[0], qty: 15, cost: 4 }, { ...prev.inv[1], qty: 2 }, { id: "c", n: "Nuevo", u: "unid.", qty: 7, min: 0, venc: "" }] };
    const out = withKardex(prev, next, { motivo: "Compra", ref: "e1" });
    expect(out.kardex!.map((m) => [m.invId, m.delta, m.motivo, m.cost])).toEqual([["a", 10, "Compra", 4], ["b", -1, "Compra", undefined], ["c", 7, "Compra", undefined]]);
    expect(withKardex(prev, prev, { motivo: "x" })).toBe(prev);
  });
  it("inventario valorizado y hoja imprimible", () => {
    const inv = [{ id: "a", n: "Resina", u: "g", qty: 20, min: 1, venc: "", cost: 7, code: "MAT-001" }];
    const v = valorizado(inv, [mv("a", "2026-11-01T10:00:00Z", 10, "Compra", 5), mv("a", "2026-11-05T10:00:00Z", 10, "Compra", 7)]);
    expect(v[0]).toMatchObject({ qty: 20, cu: 6, total: 120 });
    const reg = registroSunat(inv[0], [mv("a", "2026-11-01T10:00:00Z", 20, "Compra", 6)], null, null);
    const html = registroHtml("13.1", { clinic: "Dental Mavila", ruc: "20123456789", razonSocial: "Dental Mavila SAC", establecimiento: "Calle Távara 482", periodo: "Noviembre 2026" }, [{ item: inv[0], registro: reg }]);
    expect(html).toContain("FORMATO 13.1");
    expect(html).toContain("REGISTRO DE INVENTARIO PERMANENTE VALORIZADO");
    expect(html).toContain("20123456789");
    expect(html).toContain("SUMINISTROS DIVERSOS");
    expect(html).toContain("PROMEDIO PONDERADO");
    expect(html).toContain("TIPO DE OPERACIÓN (TABLA 12)");
    expect(registroHtml("12.1", { clinic: "X", ruc: "", razonSocial: "", establecimiento: "", periodo: "p" }, [{ item: inv[0], registro: reg }])).not.toContain("COSTO UNITARIO");
  });

  it("registro oficial: saldo inicial (16) en entradas, comprobante de la compra y documento interno con correlativo", () => {
    const item = { id: "a", qty: 16, cost: 7 };
    const doc = docDeCompra("Factura", "F001-000123", "2026-11-05");
    const moves: KardexMove[] = [{ ...mv("a", "2026-10-20T10:00:00Z", 10, "Compra", 5), id: "m1" }, { ...mv("a", "2026-11-05T10:00:00Z", 10, "Compra", 7), id: "m2", doc, op: "02" }, { ...mv("a", "2026-11-06T10:00:00Z", -4, "Consumo en atención"), id: "m3" }];
    const r = registroSunat(item, moves, "2026-11-01", "2026-11-30");
    expect(r.filas[0]).toMatchObject({ op: "16", tipo: "00", serie: "0000", numero: "0", detalle: "Saldo inicial", entrada: { q: 10, cu: 5, total: 50 } });
    expect(r.filas[1]).toMatchObject({ fecha: "2026-11-05", tipo: "01", serie: "F001", numero: "123", op: "02" });
    expect(r.filas[2]).toMatchObject({ tipo: "00", serie: "0000", numero: "3", op: "10", salida: { q: 4, cu: 6, total: 24 } });
    expect(r.entradas).toEqual({ q: 20, total: 120 });
    expect(r.salidas.q).toBe(4);
    expect(r.saldoFinal).toEqual({ q: 16, cu: 6, total: 96 });
  });
  it("catálogos de SUNAT", () => {
    expect(docDeCompra("Boleta", "B001-45", "2026-11-05")).toEqual({ fecha: "2026-11-05", tipo: "03", serie: "B001", numero: "45" });
    expect(docDeCompra("Sin comprobante", undefined, "2026-11-05")).toMatchObject({ tipo: "00", serie: "0000", numero: "0" });
    expect(docDeCompra("Recibo", "R-12", "2026-11-05").tipo).toBe("00");
    expect(unidadSunat("unid.")).toEqual({ code: "07", nombre: "UNIDADES" });
    expect(unidadSunat("cajas").code).toBe("12");
    expect(unidadSunat("g").code).toBe("06");
    expect(unidadSunat("ml")).toEqual({ code: "99", nombre: "MILILITROS" });
    expect(opDeMotivo("Compra", 5)).toBe("02");
    expect(opDeMotivo("Stock inicial del producto", 5)).toBe("16");
    expect(opDeMotivo("Consumo en atención", -1)).toBe("10");
    expect(opDeMotivo("Entrada manual", 3)).toBe("99");
  });

  it("el consumo en atención muestra el código de la cita en el detalle", () => {
    const moves = [
      { id: "m1", invId: "r", at: "2026-10-01T10:00:00Z", delta: 10, motivo: "Compra", cost: 5 },
      { id: "m2", invId: "r", at: "2026-10-02T10:00:00Z", delta: -2, motivo: "Consumo en atención", detalle: "Ana · Ortodoncia", ref: "7" },
    ];
    const reg = registroSunat({ id: "r", qty: 8, cost: 5 }, moves, null, null);
    expect(reg.filas[1].detalle).toBe("Consumo en atención · CIT-00007 · Ana · Ortodoncia");
  });
});
