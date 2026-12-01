"use client";
import { hasRole } from "@/lib/roles";
import { useMod } from "./mod";
import { currentUser, sessionStore } from "./session";

/** Solo un administrador puede corregir, anular, restablecer o eliminar cobros ya registrados (la base lo exige también). */
export function useCanFixPayments(): boolean {
  const [s] = sessionStore.useStore();
  const { data } = useMod();
  return hasRole(currentUser(s, data), "Administrador");
}
