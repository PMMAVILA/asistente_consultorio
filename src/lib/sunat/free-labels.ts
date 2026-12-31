import type { FreeCode } from "./types";

/** Motivos de entrega gratuita (catálogo 07 de SUNAT), con el nombre que ve el usuario. */
export const FREE_LABEL: Record<FreeCode, string> = {
  "16": "Entrega a trabajadores · gravado (16)", "15": "Bonificación · gravado (15)", "12": "Donación · gravado (12)", "11": "Premio · gravado (11)", "13": "Retiro · gravado (13)", "14": "Publicidad · gravado (14)",
  "21": "Transferencia gratuita · exonerado (21)",
  "34": "Convenio colectivo · inafecto (34)", "31": "Bonificación · inafecto (31)", "32": "Retiro · inafecto (32)", "33": "Muestras médicas · inafecto (33)", "35": "Premio · inafecto (35)", "36": "Publicidad · inafecto (36)", "37": "Transferencia gratuita · inafecto (37)",
};
/** Orden en que se ofrecen: primero los más comunes para un consultorio. */
export const FREE_ORDER: FreeCode[] = ["16", "15", "12", "11", "13", "14", "21", "34", "31", "32", "33", "35", "36", "37"];
