"use client";
import { useMod } from "./mod";
import { currentUser, sessionStore } from "./session";

/** Solo un administrador puede corregir, anular, restablecer o eliminar cobros ya registrados (la base lo exige también). */
export function useCanFixPayments(): boolean {
  const [s] = sessionStore.useStore();
  const { data } = useMod();
  return currentUser(s, data)?.rol === "Administrador";
}
