import type { IconName } from "@/components/ui/Icon";

export interface ReportMeta { id: string; question: string; icon: IconName; keywords: string }
export interface ReportGroup { name: string; ids: string[] }

/** Cómo se presentan los reportes: agrupados por tema, con una pregunta en lenguaje sencillo que cada uno responde. */
export const REPORT_GROUPS: ReportGroup[] = [
  { name: "Ingresos y caja", ids: ["ing", "ingd", "ses", "res", "egr", "cxc"] },
  { name: "Atención y servicios", ids: ["serv", "sdia", "ocu", "can"] },
  { name: "Pacientes", ids: ["cli", "nue"] },
  { name: "Materiales", ids: ["mat", "matsvc"] },
];

export const REPORT_META: Record<string, ReportMeta> = {
  ing: { id: "ing", question: "¿Qué tratamientos dejan más dinero?", icon: "wallet", keywords: "ventas servicios cobros tratamientos facturación" },
  ingd: { id: "ingd", question: "¿Cuánto entra cada día y cómo se paga?", icon: "banknote", keywords: "caja diario efectivo yape transferencia métodos de pago" },
  ses: { id: "ses", question: "¿Cuánto deja cada cita?", icon: "receipt", keywords: "sesión cita ticket cobros comprobantes" },
  res: { id: "res", question: "¿Estoy ganando o gastando más?", icon: "chart-column", keywords: "resultado utilidad ganancia margen caja ingresos egresos" },
  egr: { id: "egr", question: "¿En qué se va el dinero?", icon: "receipt", keywords: "gastos compras proveedores categorías" },
  cxc: { id: "cxc", question: "¿Quién me debe y hace cuánto?", icon: "wallet", keywords: "deudas saldos pendientes morosos cobrar antigüedad" },
  serv: { id: "serv", question: "¿Qué servicios se piden y cuáles rinden más?", icon: "stethoscope", keywords: "servicios citas atendidas cancelaciones ticket promedio" },
  sdia: { id: "sdia", question: "¿Qué días se trabaja más?", icon: "calendar-days", keywords: "días semana agenda demanda servicios por día" },
  ocu: { id: "ocu", question: "¿Qué tan llena está la agenda de cada doctor?", icon: "users", keywords: "ocupación capacidad doctores horarios agenda" },
  can: { id: "can", question: "¿Por qué se cancelan las citas?", icon: "circle-x", keywords: "cancelaciones motivos citas perdidas" },
  cli: { id: "cli", question: "¿Quiénes son mis pacientes y cuánto aportan?", icon: "users", keywords: "clientes pacientes historial asistencia no-show fidelidad" },
  nue: { id: "nue", question: "¿Estoy ganando pacientes nuevos?", icon: "user-plus", keywords: "nuevos registro captación crecimiento" },
  mat: { id: "mat", question: "¿Qué materiales se gastan y cuánto cuestan?", icon: "package", keywords: "materiales insumos stock inventario consumo costo" },
  matsvc: { id: "matsvc", question: "¿Cuánto material lleva cada tratamiento?", icon: "clipboard-list", keywords: "materiales por tratamiento costo por atención rentabilidad" },
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Filtra los reportes por lo que escribe el usuario (título, pregunta, tema y palabras clave; sin importar tildes ni mayúsculas). */
export function searchReports<T extends { id: string; title: string }>(reports: T[], q: string): T[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return reports;
  const group = (id: string) => REPORT_GROUPS.find((g) => g.ids.includes(id))?.name ?? "";
  return reports.filter((r) => {
    const hay = norm(`${r.title} ${REPORT_META[r.id]?.question ?? ""} ${REPORT_META[r.id]?.keywords ?? ""} ${group(r.id)}`);
    return words.every((w) => hay.includes(w));
  });
}
