/** Tipos del módulo de facturación electrónica directa con SUNAT (UBL 2.1, sendBill). Solo servidor. */

/** 01 factura · 03 boleta */
export type DocType = "01" | "03";

/** Documentos que SUNAT recibe: comprobantes y nota de crédito (07) */
export type AnyDocType = DocType | "07";

/** Tipo de documento del cliente: 1 DNI · 6 RUC · 0 sin documento (boletas hasta S/ 700) · 4 carné de extranjería · 7 pasaporte */
export type CustomerDocType = "0" | "1" | "4" | "6" | "7";

/** Afectación al IGV por ítem: 10 gravado · 20 exonerado · 30 inafecto */
export type Afectacion = "10" | "20" | "30";

/**
 * Motivo de una entrega gratuita (catálogo 07 de SUNAT):
 * 11 premio · 12 donación · 13 retiro · 14 publicidad · 15 bonificación · 16 entrega a trabajadores (gravados con IGV);
 * 21 exonerado; 31 bonificación · 32 retiro · 33 muestras médicas · 34 convenio colectivo · 35 premio · 36 publicidad · 37 inafecto.
 */
export type FreeCode = "11" | "12" | "13" | "14" | "15" | "16" | "21" | "31" | "32" | "33" | "34" | "35" | "36" | "37";
export const FREE_CODES: readonly FreeCode[] = ["11", "12", "13", "14", "15", "16", "21", "31", "32", "33", "34", "35", "36", "37"];

export interface Issuer {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  /** dirección fiscal, solo para la representación impresa */
  direccion?: string;
  /** código de establecimiento anexo SUNAT (0000 = domicilio fiscal) */
  codLocal?: string;
}

export interface Customer {
  docType: CustomerDocType;
  docNo: string;
  name: string;
  address?: string;
}

export interface Item {
  description: string;
  qty: number;
  /** precio unitario con IGV incluido (lo que ve el paciente) */
  unitPrice: number;
  code?: string;
  /** unidad SUNAT: NIU (bien) · ZZ (servicio) */
  unit?: string;
  afectacion?: Afectacion;
  /** entrega gratuita (transferencia a título gratuito): unitPrice debe ser 0 y va el valor referencial (de mercado) por unidad */
  free?: { code: FreeCode; /** valor referencial unitario; con IGV incluido si el motivo es gravado (11-16) */ refUnitPrice: number };
}

export interface Comprobante {
  type: DocType;
  /** serie: F### para facturas, B### para boletas */
  serie: string;
  numero: number;
  /** fecha de emisión AAAA-MM-DD (hora de Lima) */
  date: string;
  time: string;
  customer: Customer;
  items: Item[];
  /** tasa IGV en % (18 por defecto) */
  igvRate?: number;
}

/** Nota de crédito que anula (motivo 01) o devuelve en su totalidad (06) un comprobante ya aceptado. */
export interface CreditNote {
  /** FC## si el comprobante afectado es factura, BC## si es boleta */
  serie: string;
  numero: number;
  date: string;
  time: string;
  customer: Customer;
  items: Item[];
  ref: { type: DocType; serie: string; numero: number };
  /** catálogo 09: 01 anulación de la operación · 06 devolución total */
  reason?: "01" | "06";
  description?: string;
  igvRate?: number;
}

export interface Totals {
  gravado: number;
  exonerado: number;
  inafecto: number;
  igv: number;
  total: number;
  /** valor referencial (sin IGV) de las entregas gratuitas: no suma al total */
  gratuito: number;
  /** IGV que corresponde a las entregas gratuitas gravadas (11-16): no se cobra al cliente */
  igvGratuito: number;
}

export interface Credentials {
  /** usuario SOL secundario (sin el RUC) */
  solUser: string;
  solPass: string;
  /** llave privada y certificado en PEM */
  keyPem: string;
  certPem: string;
  /** beta (pruebas) o producción */
  env: "beta" | "prod";
}

export interface Cdr {
  /** 0 = aceptado */
  code: string;
  description: string;
  accepted: boolean;
  /** XML del CDR, tal como lo devolvió SUNAT */
  xml: string;
}

export interface EmitResult {
  fileName: string;
  /** XML firmado enviado a SUNAT */
  xml: string;
  /** hash de firma (DigestValue), va en el QR del comprobante */
  digest: string;
  totals: Totals;
  cdr: Cdr;
}

export class SunatError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "SunatError";
  }
}
