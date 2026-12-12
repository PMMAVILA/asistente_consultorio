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

/** Datos del apoderado de un menor: DNI de 8 dígitos y nombres y apellidos completos (al menos dos palabras). Devuelve el mensaje de lo que falta, o "". */
export function guardianError(v: Record<string, string>): string {
  const dni = (v.apo_dni ?? "").trim();
  const words = (v.apo_nom ?? "").trim().split(/\s+/).filter((w) => w.length >= 2);
  const out: string[] = [];
  if (!/^\d{8}$/.test(dni)) out.push("el DNI del apoderado (8 dígitos)");
  if (words.length < 2) out.push("los nombres y apellidos completos del apoderado");
  return out.length ? "Falta " + out.join(" y ") : "";
}

/** ¿La ficha pertenece a un menor de edad según la fecha de nacimiento ingresada? */
export const isMinorRecord = (v: Record<string, string>, today: string) => isMinor(ageOn(v.fnac ?? "", today));
