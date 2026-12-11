/**
 * Catálogos oficiales de SUNAT para el Registro de Inventario Permanente (Formato 12.1 en unidades físicas y 13.1 valorizado):
 * Tabla 5 (tipo de existencia), Tabla 6 (unidad de medida), Tabla 10 (tipo de comprobante) y Tabla 12 (tipo de operación).
 * Fuente: Resolución de Superintendencia N.° 234-2006/SUNAT, anexo de tablas.
 */
export const TABLA5: Record<string, string> = { "01": "MERCADERÍA", "02": "PRODUCTO TERMINADO", "03": "MATERIAS PRIMAS Y AUXILIARES - MATERIALES", "04": "ENVASES Y EMBALAJES", "05": "SUMINISTROS DIVERSOS", "99": "OTROS (ESPECIFICAR)" };
/** Unidades de medida del inventario (la misma lista en Inventario y en Egresos). */
export const UNITS = ["unid.", "cajas", "paquetes", "frascos", "pares", "g", "kg", "ml", "L"] as const;
export const TIPOS_EXISTENCIA = ["05", "03", "01", "99"] as const;
export type TipoExistencia = (typeof TIPOS_EXISTENCIA)[number];
export const TIPO_EXISTENCIA_DEFECTO: TipoExistencia = "05";

export const TABLA6: Record<string, string> = { "01": "KILOGRAMOS", "02": "LIBRAS", "03": "TONELADAS LARGAS", "04": "TONELADAS MÉTRICAS", "05": "TONELADAS CORTAS", "06": "GRAMOS", "07": "UNIDADES", "08": "LITROS", "09": "GALONES", "10": "BARRILES", "11": "LATAS", "12": "CAJAS", "13": "MILLARES", "14": "METROS CÚBICOS", "15": "METROS", "99": "OTROS (ESPECIFICAR)" };

export const TABLA10: Record<string, string> = { "00": "Otros (especificar)", "01": "Factura", "02": "Recibo por Honorarios", "03": "Boleta de Venta", "07": "Nota de crédito", "08": "Nota de débito", "09": "Guía de remisión - Remitente", "12": "Ticket o cinta emitido por máquina registradora" };

export const TABLA12: Record<string, string> = { "01": "VENTA", "02": "COMPRA", "03": "CONSIGNACIÓN RECIBIDA", "04": "CONSIGNACIÓN ENTREGADA", "05": "DEVOLUCIÓN RECIBIDA", "06": "DEVOLUCIÓN ENTREGADA", "07": "PROMOCIÓN", "08": "PREMIO", "09": "DONACIÓN", "10": "SALIDA A PRODUCCIÓN", "11": "TRANSFERENCIA ENTRE ALMACENES", "12": "RETIRO", "13": "MERMAS", "14": "DESMEDROS", "15": "DESTRUCCIÓN", "16": "SALDO INICIAL", "99": "OTROS (ESPECIFICAR)" };

/** Unidad de medida de la clínica → código de la Tabla 6 (lo que no figura va como 99 «Otros» con su nombre). */
export function unidadSunat(u: string): { code: string; nombre: string } {
  const k = u.trim().toLowerCase().replace(/\.$/, "");
  const map: Record<string, [string, string]> = { unid: ["07", "UNIDADES"], unidad: ["07", "UNIDADES"], unidades: ["07", "UNIDADES"], cajas: ["12", "CAJAS"], caja: ["12", "CAJAS"], g: ["06", "GRAMOS"], kg: ["01", "KILOGRAMOS"], l: ["08", "LITROS"], lt: ["08", "LITROS"], litros: ["08", "LITROS"], latas: ["11", "LATAS"] };
  const hit = map[k];
  if (hit) return { code: hit[0], nombre: hit[1] };
  const otros: Record<string, string> = { ml: "MILILITROS", paquetes: "PAQUETES", frascos: "FRASCOS", pares: "PARES" };
  return { code: "99", nombre: (otros[k] ?? u.trim().toUpperCase()) || "OTROS" };
}

export interface DocSunat { fecha: string; tipo: string; serie: string; numero: string }

/** Comprobante de una compra (tipo según Tabla 10, serie y número separados). Sin comprobante o sin número: tipo 00 con serie y número en cero. */
export function docDeCompra(docType: string, docNo: string | undefined, fecha: string): DocSunat {
  const tipo = docType === "Factura" ? "01" : docType === "Boleta" ? "03" : "00";
  const m = (docNo ?? "").trim().match(/^([A-Za-z0-9]{1,4})\s*[-–]\s*0*(\d{1,8})$/);
  if (m && tipo !== "00") return { fecha, tipo, serie: m[1].toUpperCase(), numero: m[2] };
  const loose = (docNo ?? "").trim();
  return { fecha, tipo, serie: m ? m[1].toUpperCase() : "0000", numero: m ? m[2] : loose.replace(/\D/g, "").replace(/^0+/, "") || "0" };
}

/** Tipo de operación (Tabla 12) según lo que originó el movimiento. */
export function opDeMotivo(motivo: string, delta: number): string {
  if (/saldo inicial|stock inicial/i.test(motivo)) return "16";
  if (/^compra$|carga masiva \(entrada\)/i.test(motivo)) return "02";
  if (/consumo en atención/i.test(motivo)) return "10";
  if (/deshacer liquidación/i.test(motivo)) return "05";
  void delta;
  return "99";
}
