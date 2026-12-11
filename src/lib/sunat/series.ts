import type { DocType } from "./types";

/**
 * Serie según el entorno: las pruebas usan series propias (999/99) para que su correlativo nunca se mezcle con el real.
 * Producción: F001/B001 y notas FC01/BC01.
 */
export function serieFor(type: DocType, env: "beta" | "prod", note = false): string {
  const p = type === "01" ? "F" : "B";
  return note ? `${p}C${env === "beta" ? "99" : "01"}` : `${p}${env === "beta" ? "999" : "001"}`;
}
