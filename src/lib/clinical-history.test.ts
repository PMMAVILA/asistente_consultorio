import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type ClinicalNote, addNote, deleteNote, notesStore, updateNote } from "./clinical";
import { dayPayments, historyHtml, historyRows, historyTotal } from "./clinical-history";
import type { Payment } from "./payments";

const pay = (id: number, amount: number, extra: Partial<Payment> = {}): Payment => ({ id, no: "B001-000200", patient: "Ana", concept: "Endodoncia", amount, method: "Efectivo", date: "", at: "2026-10-05T15:00:00Z", ...extra });
const note = (id: number, date: string, extra: Partial<ClinicalNote> = {}): ClinicalNote => ({ id, t: "Procedimiento " + id, date, doc: "Dra. Joysee", ...extra });

describe("historia clínica evolutiva", () => {
  it("ordena cronológicamente (como el cuaderno) y toma el aporte de los cobros de la cita", () => {
    const rows = historyRows(
      [note(3, "2026-10-14", { apptId: 30 }), note(1, "2026-09-25", { apptId: 10 }), note(2, "2026-10-05", { apptId: 20 })],
      [pay(1, 400, { apptId: 10 }), pay(2, 500, { apptId: 20 }), pay(3, 250, { apptId: 30 }), pay(4, 100, { apptId: 30 })],
    );
    expect(rows.map((r) => r.note.id)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.aporte)).toEqual([400, 500, 350]);
    expect(historyTotal(rows)).toBe(1250);
  });
  it("el aporte anotado a mano manda, y un cobro anulado no cuenta", () => {
    const rows = historyRows([note(1, "2026-10-05", { aporte: 120, apptId: 10 }), note(2, "2026-10-06", { apptId: 11 })], [pay(1, 999, { apptId: 10 }), pay(2, 80, { apptId: 11, voided: true })]);
    expect(rows[0]).toMatchObject({ aporte: 120, src: "manual" });
    expect(rows[1]).toMatchObject({ aporte: 0, src: "ninguno" });
  });
  it("sin cita, el aporte es lo cobrado ese día y solo se muestra en el primer registro del día", () => {
    const rows = historyRows([note(1, "2026-10-05"), note(2, "2026-10-05")], [pay(1, 200, { at: "2026-10-05T15:00:00Z" }), pay(2, 100, { at: "2026-10-06T15:00:00Z" })]);
    expect(rows.map((r) => r.aporte)).toEqual([200, 0]);
  });
  it("un cobro de otra cita con registro propio no se cuenta dos veces", () => {
    const rows = historyRows([note(1, "2026-10-05"), note(2, "2026-10-05", { apptId: 7 })], [pay(1, 300, { apptId: 7 }), pay(2, 50)]);
    expect(rows.map((r) => r.aporte)).toEqual([50, 300]);
  });
  it("cada fila conoce los cobros que componen su aporte (para mostrar el desglose)", () => {
    const rows = historyRows([note(1, "2026-10-05"), note(2, "2026-10-06", { apptId: 7 })], [pay(1, 100, { no: "B001-000175" }), pay(2, 100, { no: "B001-000178" }), pay(3, 300, { apptId: 7, no: "B001-000180", at: "2026-10-06T15:00:00Z" })]);
    expect(rows[0].pagos.map((p) => p.no)).toEqual(["B001-000175", "B001-000178"]);
    expect(rows[0]).toMatchObject({ aporte: 200, cobrado: 200, src: "cobros" });
    expect(rows[1].pagos.map((p) => p.no)).toEqual(["B001-000180"]);
  });
  it("un aporte anotado a mano conserva a la vista lo cobrado en su cita, sin sumarlo", () => {
    const [r] = historyRows([note(1, "2026-10-05", { apptId: 9, aporte: 120 })], [pay(1, 300, { apptId: 9 })]);
    expect(r).toMatchObject({ src: "manual", aporte: 120, cobrado: 300 });
    expect(historyTotal([r])).toBe(120);
  });
  it("dayPayments devuelve los cobros del día que ninguna cita reclama y no cuenta anulados", () => {
    const n = [note(1, "2026-10-05", { apptId: 7 })];
    const d = dayPayments("2026-10-05", n, [pay(1, 50), pay(2, 90, { apptId: 7 }), pay(3, 20, { voided: true })]);
    expect(d.map((p) => p.id)).toEqual([1]);
  });
  it("la hoja impresa marca los montos anotados y cita el comprobante de los cobros", () => {
    const rows = historyRows([note(1, "2026-10-05", { aporte: 400 }), note(2, "2026-10-06", { apptId: 5 })], [pay(1, 150, { apptId: 5, no: "B001-000177" })]);
    const html = historyHtml({ clinic: "X", patient: { name: "Ana" }, rows, date: (d) => d, today: "2026-11-03" });
    expect(html).toContain("(anotado)");
    expect(html).toContain("B001-000177");
    expect(html.match(/\(anotado\)/g)?.length).toBe(1);
  });
  it("la versión impresa trae las 4 columnas del cuaderno, escapa el texto y suma los aportes", () => {
    const rows = historyRows([note(1, "2026-10-05", { t: "Retiro de <pólipo> & apertura", aporte: 400 })], []);
    const html = historyHtml({ clinic: "Dental Mavila", patient: { name: "Ana", dni: "12345678" }, rows, date: (d) => d, today: "2026-11-03" });
    for (const col of ["Fecha", "Procedimiento", "Odontólogo", "Aportes"]) expect(html).toContain(col);
    expect(html).toContain("Retiro de &lt;pólipo&gt; &amp; apertura");
    expect(html).toContain("S/ 400");
    expect(html).toContain("Total de aportes");
  });
});

describe("registros de la historia", () => {
  beforeAll(() => {
    const mem = new Map<string, string>();
    const area = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    vi.stubGlobal("window", { localStorage: area, sessionStorage: area, addEventListener: () => {}, removeEventListener: () => {} });
  });
  beforeEach(() => notesStore.set({}));
  it("agrega con odontólogo, cita y autor; corrige dejando la fecha de corrección; elimina", () => {
    addNote(5, "Obturación", "2026-10-16", { doc: "Dra. Joysee", apptId: 9, author: "u1" });
    const n = notesStore.get()[5][0];
    expect(n).toMatchObject({ t: "Obturación", doc: "Dra. Joysee", apptId: 9, author: "u1" });
    updateNote(5, n.id, { t: "Obturación de Pza. 22" });
    expect(notesStore.get()[5][0]).toMatchObject({ t: "Obturación de Pza. 22", doc: "Dra. Joysee" });
    expect(notesStore.get()[5][0].edited).toBeTruthy();
    deleteNote(5, n.id);
    expect(notesStore.get()[5]).toEqual([]);
  });
});
