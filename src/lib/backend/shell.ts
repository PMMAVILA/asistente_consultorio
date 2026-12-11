"use client";
import { NAV } from "../nav";

/** Pantallas de la intranet que se guardan en el equipo para abrirlas sin internet. */
export const SHELL_URLS = ["/intranet", ...NAV.map((n) => n.href)];

/** Registra el service worker (solo en producción) y le pide guardar las pantallas de la intranet. */
export async function registerOfflineShell() {
  if (process.env.NODE_ENV !== "production" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: "warm", urls: [...new Set(SHELL_URLS)] });
  } catch { /* sin service worker la app sigue funcionando con conexión */ }
}
