import { useSyncExternalStore } from "react";

/** Estado efectivo de la licencia (lo calcula la base: ver la migración plataforma_saas). */
export type LicenseState = "activa" | "gracia" | "vencida" | "suspendida";

export interface License {
  state: LicenseState;
  plan_id: string;
  plan: string;
  period: "gratis" | "mensual" | "anual" | "permanente";
  expires_on: string | null;
  grace_days: number;
  price_pen?: number | null;
  max_users: number | null;
  max_doctors: number | null;
  max_sedes: number | null;
  storage_mb: number | null;
  modules: string[];
  clinic_name?: string;
  users?: number;
  doctors?: number;
  storage_bytes?: number;
}

/** Módulos que dependen del plan. El resto (Agenda, Pacientes, Planes, Servicios, Configuración) va en todos. */
export const OPTIONAL_MODULES = ["Inventario", "Finanzas", "Reportes", "Mensajes y campañas", "SUNAT"] as const;

/** null = sin licencia cargada (modo demo o todavía cargando): no se limita nada en pantalla; la base igual lo impide. */
let current: License | null = null;
const listeners = new Set<() => void>();
export const licenseStore = {
  get: () => current,
  set: (l: License | null) => { current = l; listeners.forEach((f) => f()); },
};
const subscribe = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb); };
export const useLicense = () => useSyncExternalStore(subscribe, () => current, () => null);

export const isWritable = (l: License | null) => !l || l.state === "activa" || l.state === "gracia";

export function moduleLicensed(l: License | null, module: string): boolean {
  if (!l) return true;
  if (!(OPTIONAL_MODULES as readonly string[]).includes(module)) return true;
  return l.modules.includes(module);
}

/** Días hasta el vencimiento (negativo si ya venció); null si no vence. Fechas en formato AAAA-MM-DD. */
export function daysLeft(l: License | null, today: string): number | null {
  if (!l?.expires_on) return null;
  const ms = Date.parse(l.expires_on + "T00:00:00Z") - Date.parse(today + "T00:00:00Z");
  return Math.round(ms / 86400000);
}

export interface LicenseNotice { level: "warn" | "error"; title: string; sub: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Aviso para la barra superior de la intranet (null si no hace falta avisar). */
export function licenseNotice(l: License | null, today: string): LicenseNotice | null {
  if (!l) return null;
  const d = daysLeft(l, today);
  const contact = "Comunícate con DentAssist para renovarla.";
  if (l.state === "suspendida") return { level: "error", title: "Consultorio suspendido", sub: `El acceso está suspendido. ${contact}` };
  if (l.state === "vencida") return { level: "error", title: "Licencia vencida: modo solo lectura", sub: `Puedes consultar y exportar, pero no registrar cambios. ${contact}` };
  if (l.state === "gracia" && d !== null) {
    const left = Math.max(0, l.grace_days + d);
    return { level: "error", title: `Tu licencia venció el ${fmt(l.expires_on!)}`, sub: `Quedan ${plural(left, "día", "días")} antes de pasar a solo lectura. ${contact}` };
  }
  if (d !== null && d <= 7) return { level: "warn", title: d === 0 ? "Tu licencia vence hoy" : `Tu licencia vence en ${plural(d, "día", "días")}`, sub: `Plan ${l.plan}, hasta el ${fmt(l.expires_on!)}. ${contact}` };
  return null;
}

const fmt = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };

/** Texto para los errores de licencia y de límites que devuelve la base (null si el error es de otro tipo). */
export function licenseErrorText(msg: string, hint?: string): string | null {
  if (msg.includes("licencia_suspendida")) return "El consultorio está suspendido. Comunícate con DentAssist.";
  if (msg.includes("licencia_vencida")) return "La licencia venció: el consultorio está en solo lectura. Comunícate con DentAssist para renovarla.";
  if (/limite_(usuarios|doctores|sedes)/.test(msg)) return hint || "Llegaste al límite de tu plan. Mejora tu plan para continuar.";
  if (msg.includes("licencia: limite de almacenamiento")) return "Llegaste al límite de almacenamiento de tu plan (o la licencia no permite subir archivos).";
  return null;
}
