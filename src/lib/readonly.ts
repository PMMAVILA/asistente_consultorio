"use client";
import { isReadOnlyUser } from "./roles";
import type { Role } from "./mod";
import { useMod } from "./mod";
import { currentUser, sessionStore } from "./session";
import { isWritable, useLicense } from "./license";

/** Módulos que ve el perfil Contable (fijo: no depende de la matriz de permisos). */
export const CONTABLE_MODULES = ["Finanzas", "Reportes", "Inventario"] as const;

export const isReadOnlyRole = (rol: Role | undefined) => rol === "Contable";

/** El perfil Contable solo consulta y exporta, igual que todos con la licencia vencida; la base de datos también lo impide. */
export function useReadOnly(): boolean {
  const [s] = sessionStore.useStore();
  const { data } = useMod();
  const license = useLicense();
  return isReadOnlyUser(currentUser(s, data)) || !isWritable(license);
}

/** Acciones que no modifican nada y siguen disponibles en solo lectura. */
export const isSafeAction = (label: string) => /exportar|descargar|imprimir|ver |excel|pdf/i.test(label);
