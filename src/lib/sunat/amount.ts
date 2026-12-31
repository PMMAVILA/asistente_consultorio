import type { Afectacion, FreeCode, Item, Totals } from "./types";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Totales del comprobante a partir de precios con IGV incluido. */
/** Afectación de una entrega gratuita según su motivo: 11-16 gravado, 21 exonerado, 31-37 inafecto. */
export const freeAfectacion = (code: FreeCode): Afectacion => (code.startsWith("1") ? "10" : code === "21" ? "20" : "30");

export function computeTotals(items: Item[], igvRate = 18): { lines: LineCalc[]; totals: Totals } {
  const lines = items.map((it): LineCalc => {
    if (it.free) {
      // Entrega gratuita: se calcula sobre el valor referencial, pero nada de esto se cobra ni suma al total.
      const af = freeAfectacion(it.free.code);
      const gross = round2(it.qty * it.free.refUnitPrice);
      const net = af === "10" ? round2(gross / (1 + igvRate / 100)) : gross;
      const igv = af === "10" ? round2(gross - net) : 0;
      const unitNet = af === "10" ? round2(it.free.refUnitPrice / (1 + igvRate / 100)) : it.free.refUnitPrice;
      return { item: it, af, gross, net, igv, unitNet, free: true };
    }
    const af: Afectacion = it.afectacion ?? "10";
    const gross = round2(it.qty * it.unitPrice);
    const net = af === "10" ? round2(gross / (1 + igvRate / 100)) : gross;
    const igv = af === "10" ? round2(gross - net) : 0;
    const unitNet = af === "10" ? round2(it.unitPrice / (1 + igvRate / 100)) : it.unitPrice;
    return { item: it, af, gross, net, igv, unitNet, free: false };
  });
  const paid = lines.filter((l) => !l.free), free = lines.filter((l) => l.free);
  const sum = (af: Afectacion, k: "net" | "igv") => round2(paid.filter((l) => l.af === af).reduce((n, l) => n + l[k], 0));
  const gratuito = round2(free.reduce((n, l) => n + l.net, 0));
  const igvGratuito = round2(free.reduce((n, l) => n + l.igv, 0));
  const gravado = sum("10", "net");
  const igv = sum("10", "igv");
  const exonerado = sum("20", "net");
  const inafecto = sum("30", "net");
  return { lines, totals: { gravado, exonerado, inafecto, igv, total: round2(gravado + exonerado + inafecto + igv), gratuito, igvGratuito } };
}

export interface LineCalc { item: Item; af: Afectacion; gross: number; net: number; igv: number; unitNet: number; /** entrega gratuita: montos sobre el valor referencial */ free: boolean }

const U = ["", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISEIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUN", "VEINTIDOS", "VEINTITRES", "VEINTICUATRO", "VEINTICINCO", "VEINTISEIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"];
const D = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const C = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

function under1000(n: number): string {
  if (n === 100) return "CIEN";
  const c = Math.floor(n / 100), r = n % 100;
  const rest = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? " Y " + U[r % 10] : "");
  return [C[c], rest].filter(Boolean).join(" ");
}

function intWords(n: number): string {
  if (n === 0) return "CERO";
  const millones = Math.floor(n / 1_000_000), miles = Math.floor((n % 1_000_000) / 1000), resto = n % 1000;
  const parts: string[] = [];
  if (millones) parts.push(millones === 1 ? "UN MILLON" : intWords(millones) + " MILLONES");
  if (miles) parts.push(miles === 1 ? "MIL" : under1000(miles).replace(/UN$/, "UN") + " MIL");
  if (resto) parts.push(under1000(resto));
  return parts.join(" ");
}

/** Monto en letras para la leyenda 1000: "CIENTO DIECIOCHO CON 00/100 SOLES". */
export function amountInWords(total: number): string {
  const t = round2(total);
  const ent = Math.floor(t), cents = Math.round((t - ent) * 100);
  return `${intWords(ent)} CON ${String(cents).padStart(2, "0")}/100 SOLES`;
}
