import { describe, expect, it } from "vitest";
import { backupSheets } from "./backup-sheets";

const tables = {
  patients: [{ id: 1, name: "Ana Ruiz", dni: "11111111" }, { id: 2, name: "Beto Paz", dni: "22222222" }],
  clinical_notes: [
    { id: 11, patient_id: 2, text: "Resina", date: "2026-10-05", doctor: "Dra. X", aporte: 50, author: "Asistente" },
    { id: 10, patient_id: 1, text: "Limpieza", date: "2026-10-01", doctor: "Dr. Y", aporte: null },
  ],
  patient_records: [
    { patient_id: 1, kind: "anamnesis", value: { v: { motivo: "Dolor", alergia: "Penicilina" }, yn: { alergia: "si", vih: "no" } } },
    { patient_id: 1, kind: "odontogram", value: { t: { "18": { s: { O: "caries" }, w: null, n: "" }, "11": { s: {}, w: "corona", n: "provisional" } } } },
    { patient_id: 2, kind: "plan", value: { name: "x", total: 4, done: 2, price: 380, paidBase: 0, items: [{ id: "a", name: "Ortodoncia", total: 4, done: 2, price: 380, paid: 180 }] } },
  ],
  payments: [{ id: 1, no: "B001-000124", patient_id: 1, patient: "Ana Ruiz", concept: "Limpieza", amount: 100, method: "Efectivo", at: "2026-10-01T10:00:00Z", voided: true }],
  patient_files: [{ id: 5, patient_id: 1, name: "rx.png", size_label: "1 MB", date: "2026-10-01", storage_path: "c/1/5-rx.png" }, { id: 6, patient_id: 1, name: "viejo.pdf", date: "2026-10-01" }],
  payment_audit: [{ id: 1, at: "2026-10-02", action: "anulado", by_name: "Admin" }],
  clinical_note_audit: [{ id: 1, at: "2026-10-02", patient_id: 1, action: "editado", old_text: "a", new_text: "b" }],
};

describe("hojas del Excel de respaldo", () => {
  const sheets = Object.fromEntries(backupSheets(tables).map((s) => [s.sheet, s]));
  it("incluye toda la información clínica y las auditorías", () => {
    for (const n of ["Historia clínica", "Historia inicial", "Odontograma", "Planes de tratamiento", "Archivos", "Auditoría de cobros", "Auditoría de historia"]) expect(sheets[n], n).toBeTruthy();
  });
  it("historia clínica con nombre de paciente, ordenada por paciente y fecha", () => {
    expect(sheets["Historia clínica"].rows.map((r) => [r.paciente, r.text])).toEqual([["Ana Ruiz", "Limpieza"], ["Beto Paz", "Resina"]]);
  });
  it("historia inicial legible: pregunta, respuesta y detalle", () => {
    const rows = sheets["Historia inicial"].rows;
    expect(rows.find((r) => r.pregunta === "Motivo de consulta")?.detalle).toBe("Dolor");
    const alergia = rows.find((r) => String(r.pregunta).includes("alergia"));
    expect(alergia).toMatchObject({ respuesta: "Sí", detalle: "Penicilina" });
  });
  it("odontograma por pieza con hallazgos", () => {
    expect(sheets["Odontograma"].rows).toEqual([
      { paciente: "Ana Ruiz", pieza: "11", hallazgos: "Corona", nota: "provisional" },
      { paciente: "Ana Ruiz", pieza: "18", hallazgos: "O: Caries", nota: "" },
    ]);
  });
  it("incluye el odontograma de la norma (inicial y evolución) en la misma hoja", async () => {
    const v2 = { initial: { items: [{ id: "a", kind: "restauracion", estado: "malo", sigla: "AM", teeth: [16], shapes: [], at: "2026-11-18T10:00:00Z", by: "Ana" }], spec: "Movilidad según Miller", log: [], locked: { at: "2026-11-18T10:05:00Z" } }, evolution: { items: [], spec: "", log: [] } };
    const s = backupSheets({ patients: [{ id: 1, name: "Ana Ruiz" }], patient_records: [{ patient_id: 1, kind: "odontogram", value: { t: {}, v2 } }] });
    const rows = s.find((x) => x.sheet === "Odontograma")!.rows;
    expect(rows[0]).toMatchObject({ pieza: "16", hallazgos: expect.stringContaining("restauración (AM) en mal estado") });
    expect(String(rows[0].nota)).toContain("Odontograma inicial (fijado)");
    expect(rows[1]).toMatchObject({ hallazgos: "Especificaciones: Movilidad según Miller" });
  });
  it("planes con saldo y cobros con estado; archivos marcan si hay contenido", () => {
    expect(sheets["Planes de tratamiento"].rows[0]).toMatchObject({ paciente: "Beto Paz", tratamiento: "Ortodoncia", saldo: 200 });
    expect(sheets["Cobros"].rows[0]).toMatchObject({ estado: "Anulado", paciente: "Ana Ruiz" });
    expect(sheets["Archivos"].rows.map((r) => r.guardado)).toEqual(["Sí", "Solo el nombre"]);
  });
});

import { countsText } from "./backend/backup";
describe("resumen de una copia", () => {
  it("muestra la historia clínica y los archivos, no solo pacientes, citas y cobros", () => {
    const t = countsText({ patients: 4, clinical_notes: 3, patient_records: 6, appointments: 133, payments: 9, patient_files: 3, archivos: 2, archivos_nuevos: 1 });
    expect(t).toContain("3 notas de historia clínica");
    expect(t).toContain("6 fichas clínicas");
    expect(t).toContain("3 archivos registrados");
    expect(t).toContain("2 archivos respaldados en Backblaze (1 nuevos)");
  });
});
