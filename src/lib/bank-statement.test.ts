import { describe, expect, it } from "vitest";
import { csvRows, parseBankAmount, parseBankDate, parseStatement, reconcile, systemMoves } from "./bank-statement";
import type { Expense } from "./expenses";
import type { Payment } from "./payments";
import { conciliationReport, limaDateOf } from "./reports";
import { apptCode } from "./receipts";

const pay = (id: number, no: string, at: string, amount: number, method: Payment["method"], extra: Partial<Payment> = {}): Payment => ({ id, no, patient: "Ana Pérez", concept: "Resina", amount, method, date: "", at, ...extra });
const ex = (id: number, date: string, amount: number, extra: Partial<Expense> = {}): Expense => ({ id, date, at: date + "T15:00:00Z", kind: "servicio", category: "Alquiler", supplier: "Inmobiliaria " + id, docType: "Factura", docNo: "F001-" + id, concept: "Alquiler", amount, method: "Transferencia", ...extra });

describe("lectura del estado de cuenta", () => {
  it("fechas en los formatos de los bancos", () => {
    expect(parseBankDate("05/11/2026")).toBe("2026-11-05");
    expect(parseBankDate("5-11-26")).toBe("2026-11-05");
    expect(parseBankDate("2026-11-05 10:22")).toBe("2026-11-05");
    expect(parseBankDate(new Date(Date.UTC(2026, 10, 5)))).toBe("2026-11-05");
    expect(parseBankDate(46331)).toBe("2026-11-05");
    expect(parseBankDate("Saldo inicial")).toBeNull();
  });
  it("montos con miles, decimales y signo", () => {
    expect(parseBankAmount("1,234.50")).toBe(1234.5);
    expect(parseBankAmount("1.234,50")).toBe(1234.5);
    expect(parseBankAmount("-150.00")).toBe(-150);
    expect(parseBankAmount("(80.00)")).toBe(-80);
    expect(parseBankAmount("S/ 80")).toBe(80);
    expect(parseBankAmount("12,5")).toBe(12.5);
    expect(parseBankAmount("")).toBeNull();
  });
  it("formato con una columna de monto (BCP), con filas de cabecera y saldo antes", () => {
    const st = parseStatement([
      ["Movimientos de la cuenta 191-..."], [],
      ["Fecha", "Fecha valuta", "Descripción operación", "Monto", "Saldo", "Operación - Número"],
      ["05/11/2026", "05/11/2026", "YAPE DE ANA PEREZ", "120.00", "1,120.00", "00123"],
      ["06/11/2026", "06/11/2026", "TRANSF. INMOBILIARIA", "-1,500.00", "-380.00", "00124"],
      ["", "", "Saldo final", "", "-380.00", ""],
    ]);
    expect(st.errors).toEqual([]);
    expect(st.moves.map((m) => [m.date, m.amount, m.op, m.desc])).toEqual([["2026-11-05", 120, "00123", "YAPE DE ANA PEREZ"], ["2026-11-06", -1500, "00124", "TRANSF. INMOBILIARIA"]]);
    expect(st.skipped).toBe(1);
  });
  it("formato con cargo y abono separados (Interbank), desde CSV con punto y coma", () => {
    const st = parseStatement(csvRows('Fecha de operación;Fecha de proceso;Nro. de operación;Descripción;Cargo;Abono;Saldo contable\n05/11/2026;05/11/2026;777;"DEP, POS VISA";;250.00;250.00\n07/11/2026;07/11/2026;778;PAGO SERV;90.50;;159.50\n'));
    expect(st.moves.map((m) => [m.date, m.amount, m.op, m.desc])).toEqual([["2026-11-05", 250, "777", "DEP, POS VISA"], ["2026-11-07", -90.5, "778", "PAGO SERV"]]);
  });
  it("sin títulos reconocibles avisa", () => {
    expect(parseStatement([["a", "b"], ["1", "2"]]).errors[0]).toMatch(/títulos/);
  });
});

describe("cruce con el sistema", () => {
  const range = { from: "2026-11-01", to: "2026-11-30" };
  const payments = [
    pay(1, "B001-1", "2026-11-05T15:00:00Z", 120, "Yape", { apptId: 11 }),
    pay(2, "B001-2", "2026-11-05T16:00:00Z", 100, "Tarjeta"),
    pay(3, "B001-3", "2026-11-05T17:00:00Z", 150, "Tarjeta"),
    pay(4, "B001-4", "2026-11-06T15:00:00Z", 80, "Efectivo"), // caja: no va al banco
    pay(5, "B001-5", "2026-11-09T15:00:00Z", 60, "Plin"), // no aparece en el banco
    pay(6, "B001-6", "2026-11-09T15:00:00Z", 999, "Yape", { voided: true }),
  ];
  const expenses = [
    ex(1, "2026-11-06", 1500),
    ex(2, "2026-11-02", 300, { due: "2026-11-20" }), // al crédito, por pagar: no salió dinero
    ex(3, "2026-10-20", 90.5, { due: "2026-11-10", paidOn: "2026-11-07" }), // pagada en el periodo
  ];
  const sys = systemMoves({ range, payments, expenses, methods: ["Yape", "Plin", "Tarjeta", "Transferencia"], limaDate: limaDateOf });
  it("solo cuenta medios del banco, vigentes, y los pagos a proveedores por la fecha en que se pagaron", () => {
    expect(sys.map((s) => [s.kind, s.date, s.amount])).toEqual([
      ["Cobro", "2026-11-05", 120], ["Cobro", "2026-11-05", 100], ["Cobro", "2026-11-05", 150],
      ["Pago a proveedor", "2026-11-06", -1500], ["Pago a proveedor", "2026-11-07", -90.5], ["Cobro", "2026-11-09", 60],
    ]);
  });
  it("concilia por monto y fecha cercana, junta el lote de tarjeta y separa lo que no cuadra", () => {
    const moves = [
      { date: "2026-11-05", amount: 120, op: "1", desc: "YAPE", row: 1 },
      { date: "2026-11-06", amount: 250, op: "2", desc: "ABONO POS", row: 2 },
      { date: "2026-11-06", amount: -1500, op: "3", desc: "TRANSF", row: 3 },
      { date: "2026-11-07", amount: -90.5, op: "4", desc: "PAGO", row: 4 },
      { date: "2026-11-08", amount: -12, op: "5", desc: "COMISION", row: 5 },
    ];
    const r = reconcile(moves, sys);
    expect(r.matched.map((m) => [m.bank.op, m.sys.map((s) => s.doc).join("+"), m.days])).toEqual([["1", "B001-1", 0], ["2", "B001-2+B001-3", 1], ["3", "Factura F001-1", 0], ["4", "Factura F001-3", 0]]);
    expect(r.bankOnly.map((m) => m.op)).toEqual(["5"]);
    expect(r.sysOnly.map((s) => s.doc)).toEqual(["B001-5"]);
  });
  it("no concilia si la fecha se aleja más de 3 días", () => {
    const r = reconcile([{ date: "2026-11-12", amount: 120, op: "", desc: "", row: 1 }], sys.filter((s) => s.doc === "B001-1"));
    expect(r.matched).toEqual([]);
  });

  it("el reporte resume la conciliación, la posición por cobrar/pagar y los pagos por cliente", () => {
    const rep = conciliationReport({ today: "2026-11-25", range, payments, expenses, patients: [], plans: {}, appts: [], bank: { moves: [{ date: "2026-11-05", amount: 120, op: "1", desc: "YAPE", row: 1 }, { date: "2026-11-08", amount: -12, op: "5", desc: "COMISION", row: 2 }], methods: ["Yape", "Plin", "Tarjeta", "Transferencia"] } });
    expect(rep.id).toBe("conc");
    const row = (label: string) => rep.summary.rows.find((r) => String(r[0]).startsWith(label));
    expect(row("Abonos conciliados")?.slice(1)).toEqual([1, 120]);
    expect(row("En el banco, sin registrar")?.slice(1)).toEqual([1, -12]);
    expect(row("En el sistema, sin ver")?.slice(1)).toEqual([5, -1280.5]);
    const cxp = rep.extra?.find((x) => x.title.startsWith("Cuentas por pagar"));
    expect(cxp?.table.rows.map((r) => [r[0], r[5], r[6], r[8]])).toEqual([["Inmobiliaria 2", "2026-11-20", 5, 300]]);
    expect(rep.detail.table.columns).toEqual(expect.arrayContaining(["Comprobante", "Código de cita", "Medio de pago"]));
    expect(rep.detail.table.rows).toHaveLength(5);
    expect(rep.detail.table.rows[0].slice(4, 6)).toEqual(["B001-1", apptCode(11)]);
    expect(rep.detail.table.rows[0][8]).toBe("Yape");
  });
  it("sin estado de cuenta, muestra los movimientos del sistema por medio de pago", () => {
    const rep = conciliationReport({ today: "2026-11-25", range, payments, expenses, patients: [], plans: {}, appts: [] });
    expect(rep.summary.columns[0]).toBe("Medio de pago");
    expect(rep.summary.rows.find((r) => r[0] === "Tarjeta")?.slice(2, 4)).toEqual([2, 250]);
    expect(rep.summary.rows.find((r) => r[0] === "Transferencia")?.slice(4, 6)).toEqual([2, 1590.5]);
  });
});
