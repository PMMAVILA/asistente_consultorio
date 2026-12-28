import type { SupabaseClient } from "@supabase/supabase-js";
import type { License, LicenseState } from "./license";
import { OPTIONAL_MODULES } from "./license";

/** Panel de la plataforma: tipos y llamadas a las funciones platform_* de la base (solo administradores de la plataforma). */

export type Period = "gratis" | "mensual" | "anual" | "permanente";

export interface Plan {
  id: string;
  name: string;
  period: Period;
  price_pen: number | null;
  max_users: number | null;
  max_doctors: number | null;
  max_sedes: number | null;
  storage_mb: number | null;
  modules: string[];
  active: boolean;
  sort: number;
  clinics?: number;
}

/** Fila de public.licenses tal cual (los límites propios en null usan los del plan; 0 = sin límite). */
export interface LicenseRow {
  clinic_id: string;
  plan_id: string;
  status: "activa" | "suspendida";
  starts_on: string;
  expires_on: string | null;
  grace_days: number;
  price_pen: number | null;
  max_users: number | null;
  max_doctors: number | null;
  max_sedes: number | null;
  storage_mb: number | null;
  modules: string[] | null;
  contact_name: string;
  contact_phone: string;
  contact_mail: string;
  ruc: string;
  notes: string;
}

export interface ClinicRow {
  id: string;
  slug: string;
  name: string;
  created_at: string;
  license: LicenseRow | null;
  effective: License | null;
  domains: string[];
  admins: { nom: string; mail: string; linked: boolean }[];
  usage: { users: number; doctors: number; sedes: number | null; patients: number; appts_30d: number; storage_bytes: number; last_activity: string | null };
}

export interface Payment { id: number; paid_on: string; amount: number; method: string; months: number; reference: string; note: string; expires_before: string | null; expires_after: string | null }
export interface LogEntry { at: string; action: string; detail: Record<string, unknown>; by: string | null }

export const MODULE_OPTIONS = OPTIONAL_MODULES;
export const PERIOD_LABEL: Record<Period, string> = { gratis: "Gratis", mensual: "Mensual", anual: "Anual", permanente: "Pago único" };
export const STATE_LABEL: Record<LicenseState, string> = { activa: "Activa", gracia: "En gracia", vencida: "Vencida", suspendida: "Suspendida" };

/** Identificador a partir del nombre: minúsculas, sin tildes, con guiones (3 a 40 caracteres). */
export type PlatformStatus = "no" | "activar" | "verificar" | "ok";

export function slugify(name: string): string {
  return name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
}
export const slugOk = (s: string) => /^[a-z0-9-]{3,40}$/.test(s);

/** Ingreso mensual recurrente estimado (licencias activas o en gracia): mensual tal cual, anual / 12; gratis y pago único no suman. */
export function monthlyRevenue(clinics: ClinicRow[]): number {
  let total = 0;
  for (const c of clinics) {
    const e = c.effective;
    if (!e || (e.state !== "activa" && e.state !== "gracia")) continue;
    const price = Number(e.price_pen ?? 0);
    if (e.period === "mensual") total += price;
    else if (e.period === "anual") total += price / 12;
  }
  return Math.round(total * 100) / 100;
}

export function countByState(clinics: ClinicRow[]): Record<LicenseState, number> {
  const r: Record<LicenseState, number> = { activa: 0, gracia: 0, vencida: 0, suspendida: 0 };
  for (const c of clinics) r[(c.effective?.state ?? "vencida") as LicenseState]++;
  return r;
}

/** "3 / 5", "3 / ∞". */
export const usageText = (used: number | null | undefined, max: number | null | undefined) => `${used ?? 0} / ${max ?? "∞"}`;

export function bytesText(b: number): string {
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

/** Fecha de vencimiento sugerida para una licencia nueva (AAAA-MM-DD), o null si no vence. */
export function defaultExpiry(period: Period, today: string): string | null {
  if (period === "gratis" || period === "permanente") return null;
  const [y, m, day] = today.split("-").map(Number);
  const [ny, nm] = period === "anual" ? [y + 1, m] : m === 12 ? [y + 1, 1] : [y, m + 1];
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate(); // 31 de enero + 1 mes = 28 (o 29) de febrero
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Mensajes de las funciones del panel. */
export function platformError(msg: string): string {
  const map: [string, string][] = [
    ["solo_plataforma", "Esta cuenta no administra la plataforma (o falta verificar el doble factor)."],
    ["slug_invalido", "Identificador inválido: de 3 a 40 letras minúsculas, números o guiones."],
    ["slug_usado", "Ese identificador ya lo usa otro consultorio."],
    ["nombre_invalido", "Escribe el nombre del consultorio."],
    ["correo_invalido", "Correo del administrador inválido."],
    ["dni_invalido", "El DNI del administrador debe tener 8 dígitos."],
    ["plan_invalido", "Elige un plan válido."],
    ["clinic_domains_pkey", "Ese dominio ya está asignado a otro consultorio."],
    ["clinic_domains_host_check", "Dominio inválido (ejemplo: www.miclinica.pe)."],
  ];
  return map.find(([k]) => msg.includes(k))?.[1] ?? (msg || "Ocurrió un error");
}

async function call<T>(db: SupabaseClient, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(platformError(error.message));
  return data as T;
}

export const platformApi = (db: SupabaseClient) => ({
  me: () => call<boolean>(db, "platform_me"),
  /** Paso de la cuenta: no administra · activar doble factor · verificar código · ok. */
  status: () => call<PlatformStatus>(db, "platform_status"),
  clinics: () => call<ClinicRow[]>(db, "platform_clinics"),
  plans: () => call<Plan[]>(db, "platform_plans"),
  savePlan: (p: Plan) => call<void>(db, "platform_save_plan", { p }),
  createClinic: (p: Record<string, unknown>) => call<string>(db, "platform_create_clinic", { p }),
  updateLicense: (clinicId: string, p: Record<string, unknown>) => call<void>(db, "platform_update_license", { p_clinic: clinicId, p }),
  addPayment: (clinicId: string, p: Record<string, unknown>) => call<string | null>(db, "platform_add_payment", { p_clinic: clinicId, p }),
  setDomains: (clinicId: string, hosts: string[]) => call<void>(db, "platform_set_domains", { p_clinic: clinicId, p_hosts: hosts }),
  history: (clinicId: string) => call<{ payments: Payment[]; log: LogEntry[] }>(db, "platform_history", { p_clinic: clinicId }),
});
