import { type DocType, docError, docLabel, docTypeOf, isDocType } from "./doc-types";

/** Mayoría de edad: debajo de esta edad la ficha clínica exige los datos del apoderado. */
export const ADULT_AGE = 18;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const valid = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

/** Edad cumplida (calendario) a la fecha `today`. null si la fecha de nacimiento no es válida o es posterior a hoy. */
export function ageOn(birth: string, today: string): number | null {
  const b = ISO.exec(birth ?? ""), t = ISO.exec(today ?? "");
  if (!b || !t) return null;
  const [by, bm, bd] = [Number(b[1]), Number(b[2]), Number(b[3])];
  const [ty, tm, td] = [Number(t[1]), Number(t[2]), Number(t[3])];
  if (!valid(by, bm, bd) || !valid(ty, tm, td)) return null;
  if (by > ty || (by === ty && (bm > tm || (bm === tm && bd > td)))) return null;
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export const isMinor = (age: number | null): boolean => age !== null && age < ADULT_AGE;

/** Datos del apoderado de un menor: tipo y número de documento válidos y nombres y apellidos completos (al menos dos palabras). Devuelve el mensaje de lo que falta, o "". */
export function guardianError(v: Record<string, string>): string {
  const words = (v.apo_nom ?? "").trim().split(/\s+/).filter((w) => w.length >= 2);
  const doc = docError(v.apo_tipo, v.apo_dni ?? "");
  const out: string[] = [];
  if (doc) out.push(isDocType(v.apo_tipo) ? "el documento del apoderado (" + doc.charAt(0).toLowerCase() + doc.slice(1) + ")" : "el tipo y número de documento del apoderado");
  if (words.length < 2) out.push("los nombres y apellidos completos del apoderado");
  return out.length ? "Falta " + out.join(" y ") : "";
}

/** ¿La ficha pertenece a un menor de edad según la fecha de nacimiento ingresada? */
export function isMinorRecord(v: Record<string, string>, today: string): boolean {
  const age = ageOn(v.fnac ?? "", today);
  if (age !== null) return isMinor(age);
  // Sin fecha de nacimiento válida: vale la edad escrita a mano.
  const manual = /^\d{1,3}$/.test((v.edad ?? "").trim()) ? Number((v.edad ?? "").trim()) : null;
  return isMinor(manual);
}

/** Cliente de una boleta: si el paciente es menor de edad (`guardian` presente) va el apoderado con su DNI; si faltan sus datos, `error` dice qué falta. Sin `guardian`, el cliente es el indicado a mano. */
export function boletaCustomer<C extends { docType: string; docNo: string; name: string }>(guardian: { tipo: string; dni: string; name: string } | undefined, manual: C): { customer: C | { docType: DocType; docNo: string; name: string }; error: string } {
  if (!guardian) return { customer: manual, error: "" };
  const error = guardianError({ apo_tipo: guardian.tipo, apo_dni: guardian.dni, apo_nom: guardian.name });
  return error ? { customer: manual, error } : { customer: { docType: guardian.tipo as DocType, docNo: guardian.dni.trim().toUpperCase(), name: guardian.name.trim().replace(/\s+/g, " ") }, error: "" };
}

/** «DNI 12345678», «Pasaporte X123456»; si falta el tipo (registro antiguo) solo «Documento …»; sin número, «sin documento». */
export function docLine(p: { docType?: string; dni: string }): string {
  if (!(p.dni ?? "").trim()) return "sin documento";
  return `${docLabel(docTypeOf(p)) || "Documento"} ${p.dni}`;
}

/** «Apoderado: Rosa Soto Pérez (DNI 45678912)» si la ficha es de un menor y tiene apoderado escrito; si es menor y falta, avisa; si es adulto, "". */
export function guardianLine(v: Record<string, string> | undefined, today: string): string {
  if (!v || !isMinorRecord(v, today)) return "";
  const nm = (v.apo_nom ?? "").trim();
  if (guardianError(v)) return "Apoderado: falta registrarlo";
  return `Apoderado: ${nm} (${docLabel(v.apo_tipo)} ${(v.apo_dni ?? "").toUpperCase()})`;
}
