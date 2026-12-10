import { type CabeceraSunat, type FormatoSunat, FORMATO_NOMBRE, type RegistroSunat, type ValorRow, cabeceraProducto } from "./kardex";
import { TABLA12 } from "./sunat-inventario";
import type { InvItem } from "./mod";

type XCell = { value: string | number; type?: StringConstructor | NumberConstructor; fontWeight?: "bold"; format?: string; backgroundColor?: string; textColor?: string; align?: "left" | "center" | "right" };
const head = (v: string): XCell => ({ value: v, fontWeight: "bold", backgroundColor: "#E8EEF7", textColor: "#0B2B5C" });
const bold = (v: string): XCell => ({ value: v, fontWeight: "bold" });
const num = (v: number, money = false): XCell => ({ value: v, type: Number, format: money ? "#,##0.00" : "#,##0.##" });
const txt = (v: string): XCell => ({ value: v, type: String });
const fecha = (iso: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const safe = (s: string) => s.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Producto";

/** Libro de Excel del registro oficial de SUNAT (Formato 13.1 o 12.1): una hoja por producto, con la cabecera y las columnas del formato. */
export async function buildRegistroWorkbook(fmt: FormatoSunat, cab: CabeceraSunat, productos: { item: Pick<InvItem, "code" | "n" | "u" | "tipo">; registro: RegistroSunat }[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const val = fmt === "13.1";
  const used = new Set<string>();
  const sheets = productos.map(({ item, registro }) => {
    const c = cabeceraProducto(item);
    const m = (x?: { q: number; cu: number; total: number }): XCell[] => (val ? (x ? [num(x.q), num(x.cu, true), num(x.total, true)] : [txt(""), txt(""), txt("")]) : [x ? num(x.q) : txt("")]);
    const g = (t: string): string[] => (val ? [`${t} cantidad`, `${t} costo unitario`, `${t} costo total`] : [`${t} cantidad`]);
    const rows: XCell[][] = [
      [bold(`FORMATO ${fmt}: ${FORMATO_NOMBRE[fmt]}`)], [],
      [bold("PERÍODO"), txt(cab.periodo)], [bold("RUC"), txt(cab.ruc)], [bold("APELLIDOS Y NOMBRES, DENOMINACIÓN O RAZÓN SOCIAL"), txt(cab.razonSocial || cab.clinic)], [bold("ESTABLECIMIENTO"), txt(cab.establecimiento)],
      [bold("CÓDIGO DE LA EXISTENCIA"), txt(c.codigo)], [bold("TIPO DE EXISTENCIA (TABLA 5)"), txt(`${c.tipo} ${c.tipoNombre}`)], [bold("DESCRIPCIÓN"), txt(c.descripcion)], [bold("CÓDIGO DE LA UNIDAD DE MEDIDA (TABLA 6)"), txt(`${c.unidad} ${c.unidadNombre}`)],
      ...(val ? [[bold("MÉTODO DE VALUACIÓN"), txt(c.metodo)]] : []), [],
      [...["Fecha", "Tipo (Tabla 10)", "Serie", "Número", "Tipo de operación (Tabla 12)", "Detalle"].map(head), ...[...g("Entradas"), ...g("Salidas"), ...g("Saldo final")].map(head)],
      ...registro.filas.map((f) => [txt(fecha(f.fecha)), txt(f.tipo), txt(f.serie), txt(f.numero), txt(`${f.op} ${TABLA12[f.op] ?? ""}`), txt(f.detalle ?? ""), ...m(f.entrada), ...m(f.salida), ...m(f.saldo)]),
      [bold("TOTALES"), txt(""), txt(""), txt(""), txt(""), txt(""), ...(val ? [num(registro.entradas.q), txt(""), num(registro.entradas.total, true), num(registro.salidas.q), txt(""), num(registro.salidas.total, true), txt(""), txt(""), txt("")] : [num(registro.entradas.q), num(registro.salidas.q), txt("")])],
    ];
    let name = safe(item.code ? `${item.code} ${item.n}` : item.n), k = 2;
    while (used.has(name)) name = safe(name.slice(0, 28)) + ` ${k++}`;
    used.add(name);
    return { data: rows, sheet: name, columns: [{ width: 12 }, { width: 14 }, { width: 10 }, { width: 12 }, { width: 28 }, { width: 38 }, ...Array.from({ length: val ? 9 : 3 }, () => ({ width: 14 }))] };
  });
  return writeXlsxFile(sheets).toBlob();
}

/** Libro de Excel con el inventario valorizado (stock por costo promedio de cada producto). */
export async function buildValorizadoWorkbook(i: { clinic: string; label: string; rows: ValorRow[] }): Promise<Blob> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const total = Math.round(i.rows.reduce((n, r) => n + r.total, 0) * 100) / 100;
  const rows: XCell[][] = [
    [bold("INVENTARIO VALORIZADO · MÉTODO PROMEDIO PONDERADO")], [txt(`${i.clinic} · ${i.label}`)], [],
    [head("Código"), head("Producto"), head("Unidad"), head("Stock"), head("Costo promedio"), head("Valor")],
    ...i.rows.map((r) => [txt(r.code), txt(r.n), txt(r.u), num(r.qty), num(r.cu, true), num(r.total, true)]),
    [txt(""), bold("Total"), txt(""), txt(""), txt(""), { ...num(total, true), fontWeight: "bold" as const }],
  ];
  return writeXlsxFile([{ data: rows, sheet: "Inventario valorizado", columns: [{ width: 12 }, { width: 38 }, { width: 10 }, { width: 12 }, { width: 16 }, { width: 16 }] }]).toBlob();
}
