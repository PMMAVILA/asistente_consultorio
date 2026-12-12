/** Tipos de documento de identidad de las personas (catálogo 06 de SUNAT): 1 DNI · 4 carné de extranjería · 7 pasaporte. */
export type DocType = "1" | "4" | "7";
export const DOC_TYPES: { code: DocType; label: string; hint: string }[] = [
  { code: "1", label: "DNI", hint: "8 dígitos" },
  { code: "4", label: "Carné de extranjería", hint: "9 a 12 letras o números" },
  { code: "7", label: "Pasaporte", hint: "6 a 12 letras o números" },
];
export const docLabel = (t: string | undefined) => DOC_TYPES.find((d) => d.code === t)?.label ?? "";
export const isDocType = (t: unknown): t is DocType => t === "1" || t === "4" || t === "7";

/** Limpia lo que se escribe según el tipo: DNI solo dígitos (8); los demás, letras y números en mayúscula (12). */
export function normalizeDoc(type: string | undefined, raw: string): string {
  if (type === "1") return raw.replace(/\D/g, "").slice(0, 8);
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

/** Mensaje de lo que falta o está mal en el documento, o "" si es válido. */
export function docError(type: string | undefined, no: string): string {
  if (!isDocType(type)) return "Elige el tipo de documento";
  const n = (no ?? "").trim();
  if (type === "1") return /^\d{8}$/.test(n) ? "" : "El DNI debe tener 8 dígitos";
  if (type === "4") return /^[A-Z0-9]{9,12}$/.test(n.toUpperCase()) ? "" : "El carné de extranjería debe tener de 9 a 12 caracteres";
  return /^[A-Z0-9]{6,12}$/.test(n.toUpperCase()) ? "" : "El pasaporte debe tener de 6 a 12 caracteres";
}

/** Tipo de documento de un paciente: el elegido o, en los registros antiguos, DNI si el número tiene 8 dígitos. */
export const docTypeOf = (p: { docType?: string; dni: string }): DocType | undefined => (isDocType(p.docType) ? p.docType : /^\d{8}$/.test(p.dni ?? "") ? "1" : undefined);
