import { type DocRow, DOC_NAME, resumen } from "./list";

type XCell = { value: string | number; type?: StringConstructor | NumberConstructor; fontWeight?: "bold"; format?: string; backgroundColor?: string; textColor?: string };
const head = (v: string): XCell => ({ value: v, fontWeight: "bold", backgroundColor: "#E8EEF7", textColor: "#0B2B5C" });
const bold = (v: string): XCell => ({ value: v, fontWeight: "bold" });
const txt = (v: string): XCell => ({ value: v, type: String });
const money = (v: number, b = false): XCell => ({ value: v, type: Number, format: "#,##0.00", ...(b ? { fontWeight: "bold" as const } : {}) });
const fecha = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const DOC_ID: Record<string, string> = { "01": "01", "03": "03", "07": "07" };

/** Excel con los comprobantes electrónicos emitidos en un mes, para el contador o para cruzar con el SIRE. */
export async function buildComprobantesWorkbook(i: { clinic: string; ruc: string; month: string; rows: DocRow[] }): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const s = resumen(i.rows);
  const data: XCell[][] = [
    [bold("COMPROBANTES ELECTRÓNICOS EMITIDOS")], [txt(`${i.clinic} · RUC ${i.ruc} · Periodo ${i.month}`)], [],
    [head("Fecha"), head("Tipo (Tabla 10)"), head("Tipo"), head("Comprobante"), head("Serie"), head("Número"), head("Documento del cliente"), head("Cliente"), head("Base imponible"), head("IGV"), head("Total"), head("Estado SUNAT"), head("Anula a"), head("Entorno")],
    ...i.rows.map((d) => [txt(fecha(d.issued_on)), txt(DOC_ID[d.doc_type] ?? d.doc_type), txt(DOC_NAME[d.doc_type] ?? d.doc_type), txt(`${d.serie}-${d.numero}`), txt(d.serie), { value: d.numero, type: Number } as XCell, txt(d.customer_doc ?? ""), txt(d.customer_name ?? ""), money(d.total - d.igv), money(d.igv), money(d.total), txt(d.status === "aceptado" ? "Aceptado" : d.status === "rechazado" ? `Rechazado${d.cdr_code ? ` (${d.cdr_code})` : ""}` : "Pendiente"), txt(d.ref_serie ? `${d.ref_serie}-${d.ref_numero}` : ""), txt(d.env === "prod" ? "Producción" : "Pruebas")]),
    [],
    [bold("Ventas aceptadas"), ...Array(9).fill(txt("")), money(s.ventas, true)],
    [bold("Notas de crédito aceptadas"), ...Array(9).fill(txt("")), money(s.notas, true)],
    [bold("Neto del mes"), ...Array(9).fill(txt("")), money(s.neto, true)],
  ];
  return writeXlsxFile([{ data, sheet: "Comprobantes", columns: [{ width: 12 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 8 }, { width: 10 }, { width: 16 }, { width: 34 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 18 }, { width: 14 }, { width: 12 }] }]).toBlob();
}
