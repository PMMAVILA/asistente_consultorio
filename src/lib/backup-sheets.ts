import { textoHallazgo } from "./odontogram-norma";
import { HABITOS, RISKS, SUFRE, TXT_ACLAR, TXT_CIERRE, TXT_EGEN, TXT_ESTO, TXT_INICIO, VITALES, ODO_TOOLS, type Anamnesis, type Odontogram, type TreatmentPlan, planItems } from "./clinical";

type Row = Record<string, unknown>;
export interface SheetDef { sheet: string; cols: [string, string, number][]; rows: Row[] }

const round2 = (n: number) => Math.round(n * 100) / 100;
const toolName = Object.fromEntries(ODO_TOOLS.map((t) => [t[0], t[1].replace(/ \(.*\)$/, "")]));

/**
 * Hojas legibles del libro de Excel: además de pacientes, citas y cobros, incluye TODA la información clínica
 * (historia clínica evolutiva, historia inicial, odontograma, planes de tratamiento) y los archivos y auditorías.
 */
export function backupSheets(t: Record<string, Row[]>): SheetDef[] {
  const get = (k: string) => t[k] ?? [];
  const name = new Map(get("patients").map((p) => [Number(p.id), String(p.name ?? "")]));
  const who = (id: unknown) => name.get(Number(id)) ?? `Paciente ${id}`;
  const byPatient = (a: Row, b: Row) => who(a.patient_id).localeCompare(who(b.patient_id), "es");
  const records = (kind: string) => get("patient_records").filter((r) => r.kind === kind).sort(byPatient);

  const notes = get("clinical_notes").slice().sort((a, b) => byPatient(a, b) || String(a.date).localeCompare(String(b.date)) || Number(a.id) - Number(b.id))
    .map((n) => ({ ...n, paciente: who(n.patient_id) }));

  const anam: Row[] = [];
  const addQ = (p: string, sec: string, list: [string, string, string?][], a: Anamnesis) => {
    for (const [k, q] of list) {
      const yn = a.yn?.[k], detail = a.v?.[k];
      if (yn || detail) anam.push({ paciente: p, seccion: sec, pregunta: q, respuesta: yn === "si" ? "Sí" : yn === "no" ? "No" : "", detalle: detail ?? "" });
    }
  };
  const addT = (p: string, sec: string, list: [string, string, number][], a: Anamnesis) => {
    for (const [k, q] of list) if (a.v?.[k]) anam.push({ paciente: p, seccion: sec, pregunta: q, respuesta: "", detalle: a.v[k] });
  };
  for (const r of records("anamnesis")) {
    const a = (r.value ?? {}) as Anamnesis, p = who(r.patient_id);
    addT(p, "Motivo y antecedentes", TXT_INICIO, a);
    addQ(p, "Riesgos médicos", RISKS, a);
    addQ(p, "Padece o ha padecido", SUFRE, a);
    addQ(p, "Hábitos", HABITOS, a);
    addT(p, "Aclaraciones", TXT_ACLAR, a);
    for (const [k, label] of VITALES) if (a.v?.[k]) anam.push({ paciente: p, seccion: "Funciones vitales", pregunta: label, respuesta: "", detalle: a.v[k] });
    addT(p, "Examen general", TXT_EGEN, a);
    addT(p, "Examen estomatológico", TXT_ESTO, a);
    addT(p, "Cierre", TXT_CIERRE, a);
  }

  const odo: Row[] = [];
  for (const r of records("odontogram")) {
    const o = (r.value ?? {}) as Odontogram;
    for (const [pieza, tooth] of Object.entries(o.t ?? {}).sort((x, y) => Number(x[0]) - Number(y[0]))) {
      const surf = Object.entries(tooth.s ?? {}).map(([s, tool]) => `${s}: ${toolName[tool as string] ?? tool}`);
      const hallazgos = [tooth.w ? toolName[tooth.w] ?? tooth.w : "", ...surf].filter(Boolean).join(" · ");
      if (hallazgos || tooth.n) odo.push({ paciente: who(r.patient_id), pieza, hallazgos, nota: tooth.n ?? "" });
    }
    // Odontograma de la Norma Técnica: inicial (inalterable) y evolución, con sus especificaciones.
    for (const [cual, chart] of [["Odontograma inicial", o.v2?.initial], ["Evolución del tratamiento", o.v2?.evolution]] as const) {
      if (!chart) continue;
      for (const f of chart.items) odo.push({ paciente: who(r.patient_id), pieza: f.teeth.join("–"), hallazgos: textoHallazgo(f), nota: `${cual}${chart.locked ? " (fijado)" : ""} · ${String(f.at).slice(0, 10)}${f.by ? " · " + f.by : ""}` });
      for (const x of chart.obs ?? []) odo.push({ paciente: who(r.patient_id), pieza: x.tooth ? String(x.tooth) : "", hallazgos: `Observación: ${x.text}`, nota: `${cual} · ${String(x.at).slice(0, 10)}${x.by ? " · " + x.by : ""}` });
      if (chart.spec?.trim()) odo.push({ paciente: who(r.patient_id), pieza: "", hallazgos: `Especificaciones: ${chart.spec.trim()}`, nota: cual });
    }
  }

  const plans: Row[] = [];
  for (const r of records("plan")) {
    const pl = r.value as TreatmentPlan;
    for (const it of planItems(pl)) {
      plans.push({ paciente: who(r.patient_id), tratamiento: it.name, total: it.total, done: it.done, price: it.price, paid: it.paid ?? 0, saldo: round2(it.price - (it.paid ?? 0)), initial: it.initial ?? "", at: it.at ?? "" });
    }
  }

  const pays = get("payments").slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).map((p) => ({ ...p, estado: p.voided ? "Anulado" : "Vigente", paciente: p.patient_id != null ? who(p.patient_id) : p.patient }));
  const expenses = get("expenses").slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.id) - Number(b.id)).map((e) => ({ ...e, kind: e.kind === "suministro" ? "Suministro" : "Servicio o tercero", comprobante: `${e.doc_type ?? ""}${e.doc_no ? " " + e.doc_no : ""}`, estado: e.voided ? "Anulado" : e.due && !e.paid_on ? `Por pagar (vence ${e.due})` : e.paid_on ? `Pagado ${e.paid_on}` : "Vigente" }));
  const files = get("patient_files").map((f) => ({ ...f, paciente: who(f.patient_id), guardado: f.storage_path ? "Sí" : "Solo el nombre" }));
  const payAudit = get("payment_audit").slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const noteAudit = get("clinical_note_audit").slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).map((a) => ({ ...a, paciente: who(a.patient_id) }));

  return [
    { sheet: "Pacientes", cols: [["name", "Nombre", 34], ["dni", "DNI", 12], ["phone", "Celular", 14], ["email", "Correo", 28], ["alerts", "Alertas", 24], ["created_at", "Alta", 22]], rows: get("patients") },
    { sheet: "Historia clínica", cols: [["paciente", "Paciente", 32], ["date", "Fecha", 12], ["text", "Procedimiento", 60], ["doctor", "Odontólogo", 26], ["aporte", "Aporte (S/)", 12], ["author", "Registró", 22], ["edited_at", "Editado", 22]], rows: notes },
    { sheet: "Historia inicial", cols: [["paciente", "Paciente", 32], ["seccion", "Sección", 24], ["pregunta", "Pregunta", 60], ["respuesta", "Respuesta", 10], ["detalle", "Detalle", 50]], rows: anam },
    { sheet: "Odontograma", cols: [["paciente", "Paciente", 32], ["pieza", "Pieza", 8], ["hallazgos", "Hallazgos", 50], ["nota", "Nota", 40]], rows: odo },
    { sheet: "Planes de tratamiento", cols: [["paciente", "Paciente", 32], ["tratamiento", "Tratamiento", 34], ["total", "Sesiones previstas", 12], ["done", "Sesiones hechas", 12], ["price", "Precio (S/)", 12], ["paid", "Pagado (S/)", 12], ["saldo", "Saldo (S/)", 12], ["initial", "Pago inicial (S/)", 14], ["at", "Alta", 12]], rows: plans },
    { sheet: "Citas", cols: [["date", "Fecha", 12], ["slot", "Tramo", 8], ["patient_name", "Paciente", 30], ["service", "Servicio", 26], ["status", "Estado", 14], ["phone", "Celular", 14], ["notes", "Notas", 40]], rows: get("appointments") },
    { sheet: "Cobros", cols: [["no", "Comprobante", 16], ["at", "Fecha", 22], ["paciente", "Paciente", 30], ["concept", "Concepto", 34], ["amount", "Monto (S/)", 12], ["method", "Método", 14], ["estado", "Estado", 10]], rows: pays },
    { sheet: "Egresos", cols: [["date", "Fecha"], ["kind", "Tipo"], ["supplier", "Proveedor"], ["ruc", "RUC"], ["comprobante", "Comprobante"], ["concept", "Concepto"], ["category", "Categoría"], ["method", "Método"], ["amount", "Monto (S/)"], ["estado", "Estado"], ["by_name", "Registró"]].map(([k, h], n) => [k, h, [12, 14, 30, 14, 20, 40, 24, 14, 12, 24, 24][n]] as [string, string, number]), rows: expenses },
    { sheet: "Archivos", cols: [["paciente", "Paciente", 32], ["name", "Archivo", 44], ["size_label", "Tamaño", 10], ["date", "Fecha", 12], ["guardado", "Contenido guardado", 18]], rows: files },
    { sheet: "Auditoría de cobros", cols: [["at", "Cuándo", 22], ["receipt_no", "Comprobante", 16], ["patient", "Paciente", 28], ["action", "Acción", 12], ["old_amount", "Monto anterior", 12], ["new_amount", "Monto nuevo", 12], ["old_method", "Método anterior", 14], ["new_method", "Método nuevo", 14], ["by_name", "Quién", 26]], rows: payAudit },
    { sheet: "Auditoría de historia", cols: [["at", "Cuándo", 22], ["paciente", "Paciente", 28], ["action", "Acción", 12], ["old_text", "Texto anterior", 50], ["new_text", "Texto nuevo", 50], ["by_name", "Quién", 26]], rows: noteAudit },
    { sheet: "Personal", cols: [["nom", "Nombre", 32], ["dni", "DNI", 12], ["mail", "Correo", 30], ["tel", "Celular", 14], ["rol", "Perfil", 16], ["active", "Activo", 8]], rows: get("staff") },
  ];
}
