"use client";
import type { Session as SbSession } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { sessionStore } from "../session";
import { getClient } from "./client";
import { PLATFORM_PANEL, clinicSlug, SUPABASE_KEY, SUPABASE_URL, isRemote } from "./config";
import { releaseReceiptPool, startReceiptPool, stopReceiptPool, restoreStoredReceiptPool } from "./receipts";
import { clearSnapshots, defaultKV, getOffline, isNetworkError, isOffline, loadSnapshot, onReconnect, saveSnapshotMeta, setOffline, startConnectivityWatch } from "./offline";
import { flushQueue, hydrateAll, loadPublic, refreshAll, refreshIfStale, resetAll, setCtx, setQueueUser, startRealtime, stopRealtime } from "./sync";
import { registerSpecs } from "./specs";
import { registerOfflineShell } from "./shell";
import { agentReady } from "./agent";
import { checkPassword, makeVerifier, verifierKey, type Verifier } from "./offline-auth";
import { isWritable, licenseStore, type License } from "../license";

/** loading: comprobando · anon: sin sesión · mfa: falta el código del doble factor · denied: con cuenta pero sin ficha de personal · ready: datos cargados */
export type AuthStatus = "off" | "loading" | "anon" | "mfa" | "denied" | "ready" | "nodata";
export interface AuthState { status: AuthStatus; email?: string }

let state: AuthState = { status: isRemote ? "loading" : "off" };
const listeners = new Set<() => void>();
const set = (s: AuthState) => {
  state = s;
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
/** Actualiza los datos de la empresa (se usa al entrar a cada módulo). */
export const refreshData = () => (isRemote ? refreshIfStale(2000) : Promise.resolve());
export const getAuth = () => state;
export const useAuth = () => useSyncExternalStore(subscribe, () => state, () => state);

let started = false;
let readyFor: string | null = null;
let entering: Promise<void> | null = null;

/** Abre la app con la copia local (sin conexión). Devuelve false si este equipo no tiene copia de ese usuario. */
async function openOffline(userId: string, email: string): Promise<boolean> {
  const snap = await loadSnapshot(userId);
  if (!snap) { setOffline(true); set({ status: "nodata", email }); return false; }
  registerSpecs();
  setQueueUser(userId);
  restoreStoredReceiptPool(userId);
  hydrateAll(snap.data);
  sessionStore.set({ userId: snap.meta.staffId, email: snap.meta.email });
  setOffline(true, snap.meta.savedAt);
  set({ status: "ready", email });
  return true;
}

/** Credenciales con las que se entró sin conexión: al volver el internet se inicia sesión de verdad con ellas (solo en memoria). */
let offlineEntry: { email: string; password: string } | null = null;

async function signInOffline(email: string, password: string): Promise<{ message: string } | null> {
  const v = (await defaultKV().get(verifierKey(email)).catch(() => undefined)) as Verifier | undefined;
  if (!v) return { message: "OFFLINE:Sin internet. Esta cuenta aún no entró con conexión en este equipo: conéctate una vez para poder trabajar sin internet después." };
  if (!(await checkPassword(v, password))) return { message: "Correo o contraseña incorrectos" };
  if (!(await openOffline(v.userId, v.email))) return { message: "OFFLINE:Sin internet y sin copia guardada de esta cuenta en este equipo." };
  offlineEntry = { email: v.email, password };
  return null;
}

async function enter(session: SbSession | null) {
  const db = getClient();
  if (!session) {
    readyFor = null;
    stopRealtime(db);
    setCtx(null);
    setQueueUser(null);
    stopReceiptPool();
    resetAll();
    sessionStore.set(null);
    licenseStore.set(null);
    // Sin conexión, una sesión que no se puede renovar no es un cierre de sesión; con el agente la copia queda en el disco de la clínica.
    if (!isOffline() && !(await agentReady())) void clearSnapshots();
    set({ status: "anon" });
    if (!isOffline()) await loadPublic(db, clinicSlug());
    return;
  }
  if (readyFor === session.user.id) return;
  // Doble factor: si la cuenta lo activó, la base no entrega datos hasta verificar el código (aal2). Se lee de la sesión local, sin red.
  if (!isOffline()) {
    const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      readyFor = null; stopRealtime(db); setCtx(null); stopReceiptPool(); resetAll(); sessionStore.set(null);
      set({ status: "mfa", email: session.user.email });
      return;
    }
  }
  set({ status: "loading", email: session.user.email });
  // Quien trabaja en varios consultorios entra al del dominio que visita (o al primero).
  const { data, error } = await db.from("staff").select("id, clinic_id, clinics(slug)").eq("user_id", session.user.id).eq("active", true).order("created_at").limit(20);
  const rows = (data ?? []) as unknown as { id: string; clinic_id: string; clinics: { slug: string } | null }[];
  const row = rows.find((r) => r.clinics?.slug === clinicSlug()) ?? rows[0];
  if (error && (isNetworkError(error) || isOffline())) {
    // Sin conexión: se abre con la copia local de la última vez.
    await openOffline(session.user.id, session.user.email ?? "");
    return;
  }
  if (error || !row) {
    setCtx(null);
    stopReceiptPool();
    resetAll();
    sessionStore.set(null);
    // Un consultorio suspendido no entrega datos: se carga su licencia para mostrar el motivo.
    licenseStore.set(error ? null : await loadLicense(db, null));
    set({ status: "denied", email: session.user.email });
    await loadPublic(db, clinicSlug());
    return;
  }
  const ctx = { db, clinicId: row.clinic_id };
  const license = await loadLicense(db, row.clinic_id);
  licenseStore.set(license);
  setCtx(ctx);
  setQueueUser(session.user.id);
  await flushQueue(); // primero se envía lo hecho sin conexión; después se actualiza desde el servidor
  await refreshAll();
  sessionStore.set({ userId: row.id, email: session.user.email ?? "" });
  void saveSnapshotMeta({ userId: session.user.id, staffId: row.id, clinicId: row.clinic_id, email: session.user.email ?? "" });
  readyFor = session.user.id;
  startRealtime(ctx);
  if (isWritable(license)) startReceiptPool(db, session.user.id); // con la licencia vencida no se reservan números de comprobante
  set({ status: "ready", email: session.user.email });
}

/** Licencia del consultorio (plan, vencimiento, límites y uso). null si no se pudo leer: la base igual aplica los límites. */
async function loadLicense(db: ReturnType<typeof getClient>, clinicId: string | null): Promise<License | null> {
  try {
    const { data, error } = await db.rpc("my_license", { p_clinic: clinicId });
    return error || !data ? null : (data as License);
  } catch {
    return null;
  }
}

/** Vuelve a leer la licencia (p. ej. después de crear un usuario, para actualizar el uso). */
export async function refreshLicense() {
  const c = (await import("./sync")).getCtx();
  if (c) licenseStore.set(await loadLicense(c.db, c.clinicId));
}

/**
 * Panel de la plataforma: solo se sigue la sesión (sin datos de ninguna clínica, sin copia local ni modo sin internet).
 * Con sesión iniciada el estado queda en "denied" (cuenta sin clínica cargada); el panel pregunta a la base si es administrador.
 */
function initPanelAuth() {
  const db = getClient();
  db.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
      void (async () => {
        if (!session) return set({ status: "anon" });
        const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") return set({ status: "mfa", email: session.user.email });
        set({ status: "denied", email: session.user.email });
      })().catch(() => set({ status: "anon" }));
    }, 0);
  });
}

/** Arranca la conexión (una vez): sesión, datos de la empresa y tiempo real. En modo demo no hace nada. */
export function initBackend() {
  if (!isRemote || started) return;
  started = true;
  if (PLATFORM_PANEL) return initPanelAuth();
  registerSpecs();
  const db = getClient();
  startConnectivityWatch();
  void registerOfflineShell();
  // Reintento automático: si quedó algo por enviar y hay conexión, se vuelve a intentar cada 30 s (lo rechazado por el servidor espera la revisión manual).
  setInterval(() => { const o = getOffline(); if (!o.offline && o.queued - o.failed > 0) void flushQueue(); if (!o.offline) void import("../sunat/pending").then((m) => m.flushPendingEmissions()).catch(() => {}); }, 30000);
  void import("../sunat/pending").then((m) => m.loadPendingEmissions()).catch(() => {});
  void import("./sync").then((m) => m.updateConflictCount());
  // Al volver la conexión: si se cayó con la sesión abierta solo se actualizan los datos; si se abrió sin conexión se entra de nuevo.
  onReconnect(() => {
    if (offlineEntry && !readyFor) { const c = offlineEntry; offlineEntry = null; void db.auth.signInWithPassword({ email: c.email, password: c.password }); return; }
    if (readyFor) { void flushQueue().then(() => refreshAll()); return; }
    void db.auth.getSession().then(({ data }) => { if (data.session) entering = (entering ?? Promise.resolve()).then(() => enter(data.session)).catch(() => set({ status: "anon" })); });
  });
  // Al volver a la pestaña se actualiza lo que haya cambiado mientras tanto.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshIfStale(10000);
  });
  db.auth.onAuthStateChange((event, session) => {
    // No se llama a la base dentro del callback (puede bloquear el cliente de autenticación).
    setTimeout(() => {
      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
      entering = (entering ?? Promise.resolve()).then(() => enter(session)).catch(() => set({ status: "anon" }));
    }, 0);
  });
}

export async function signInWithPassword(email: string, password: string): Promise<{ message: string } | null> {
  if (isOffline()) return signInOffline(email, password);
  const { data, error } = await getClient().auth.signInWithPassword({ email, password });
  if (error && isNetworkError(error)) return signInOffline(email, password);
  if (!error && data.user) void makeVerifier(email, data.user.id, password).then((v) => defaultKV().set(verifierKey(email), v)).catch(() => {}); // para poder entrar sin internet la próxima vez
  return error;
}
export const signOutRemote = async () => {
  if (!isOffline()) await flushQueue(); // no se cierra sesión dejando cambios sin enviar si hay conexión
  if (!isOffline()) await releaseReceiptPool(getClient());
  offlineEntry = null;
  // Con el agente de Windows la copia queda en el disco para poder entrar sin internet después de cerrar sesión (equipos de la clínica).
  if (!(await agentReady())) await clearSnapshots();
  void (await getClient().auth.signOut());
};
export const sendReset = async (email: string) => (await getClient().auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/intranet/nueva-clave" })).error;
export const updatePassword = async (password: string) => (await getClient().auth.updateUser({ password })).error;
export const signUp = async (email: string, password: string) => {
  const { data, error } = await getClient().auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + "/intranet/registro" } });
  return { error, needsConfirm: !error && !data.session };
};
export async function bootstrapClinic(a: { code: string; slug: string; name: string; nom: string; dni: string; tel: string }) {
  const db = getClient();
  const { error } = await db.rpc("bootstrap_clinic", { p_code: a.code, p_slug: a.slug, p_name: a.name, p_nom: a.nom, p_dni: a.dni, p_tel: a.tel });
  if (error) return error;
  readyFor = null;
  const { data } = await db.auth.getSession();
  entering = (entering ?? Promise.resolve()).then(() => enter(data.session));
  await entering;
  return null;
}

/** Regla de contraseña del proyecto (mayúscula, minúscula, número y símbolo, 8+), verificada antes de enviar. */
export function passwordProblem(p: string): string {
  if (p.length < 8) return "La contraseña debe tener al menos 8 caracteres";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p) || !/[^A-Za-z0-9]/.test(p)) return "La contraseña debe incluir mayúscula, minúscula, número y un símbolo (por ejemplo ! @ # $ *)";
  return "";
}

/** Mensajes de Supabase Auth en español. */
export function authMessage(m: string): string {
  if (/should contain at least one character/i.test(m)) return "La contraseña debe incluir mayúscula, minúscula, número y un símbolo (por ejemplo ! @ # $ *)";
  if (/weak|pwned|leaked|easy to guess/i.test(m)) return "Esa contraseña es muy común o apareció en filtraciones. Elige otra";
  if (/rate limit|too many/i.test(m)) return "Demasiados intentos. Espera unos minutos y vuelve a probar";
  if (/registered/i.test(m)) return "Ese correo ya tiene cuenta: usa «Ya tengo cuenta»";
  return m;
}

/** Envía la invitación por correo a una persona del personal. Reintenta mientras su ficha termina de guardarse. */
export async function inviteStaff(email: string, opts: { clinicId?: string; origin?: string } = {}): Promise<"ok" | "linked" | "registered" | "limit" | "notauth" | "fail"> {
  const db = getClient();
  const redirectTo = (opts.origin || window.location.origin) + "/intranet/nueva-clave";
  for (let i = 0; i < 5; i++) {
    const { data, error } = await db.functions.invoke("invite-staff", { body: { email, redirectTo, ...(opts.clinicId ? { clinicId: opts.clinicId } : {}) } });
    if (!error && (data as { ok?: boolean } | null)?.ok) return "ok";
    let code = "", detail = "";
    try { const b = (await (error as { context?: Response } | null)?.context?.json()) as { error?: string; detail?: string } | undefined; code = b?.error ?? ""; detail = b?.detail ?? ""; } catch { /* sin detalle */ }
    if (code === "not_staff" && i < 4) { await new Promise((r) => setTimeout(r, 1500)); continue; }
    if (code === "already_linked") return "linked";
    if (code === "already_registered") return "registered";
    if (code === "rate_limited") return "limit";
    if (/not authorized|not allowed/i.test(detail)) return "notauth";
    return "fail";
  }
  return "fail";
}

/** El administrador genera un código de acceso de un solo uso (72 h) para una persona del personal. */
export async function createStaffCode(staffId: string): Promise<{ code?: string; error?: string }> {
  const { data, error } = await getClient().rpc("create_staff_code", { p_staff: staffId });
  if (error) return { error: error.message };
  return { code: String(data) };
}

/** Registro con código: crea la cuenta del personal y abre sesión. */
export async function redeemStaffCode(a: { email: string; dni: string; code: string; password: string }): Promise<string> {
  const { data, error } = await getClient().functions.invoke("redeem-staff-code", { body: a });
  if (error || !(data as { ok?: boolean } | null)?.ok) {
    let code = "", detail = "";
    try { const b = (await (error as { context?: Response } | null)?.context?.json()) as { error?: string; detail?: string } | undefined; code = b?.error ?? ""; detail = b?.detail ?? ""; } catch { /* sin detalle */ }
    if (code === "invalid") return "Los datos no coinciden o el código venció. Pide uno nuevo a tu administrador";
    if (code === "already_registered") return "Ese correo ya tiene cuenta: entra con tu contraseña o usa «Recuperar contraseña»";
    if (code === "weak_password") return authMessage(detail);
    return "No se pudo completar el registro. Intenta de nuevo";
  }
  const err = await signInWithPassword(a.email.trim(), a.password);
  return err ? "Cuenta creada. Ahora inicia sesión con tu correo y contraseña" : "";
}

/** ¿Está activado el acceso con Google en el proyecto? (se consulta antes para no mandar al usuario a una página de error) */
export async function googleEnabled(): Promise<boolean> {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    if (!r.ok) return false;
    return Boolean(((await r.json()) as { external?: { google?: boolean } }).external?.google);
  } catch {
    return false;
  }
}

/** Entrar con Google. Devuelve un mensaje si no se pudo iniciar; si todo va bien el navegador sale hacia Google. */
export async function signInWithGoogle(): Promise<string> {
  if (!(await googleEnabled())) return "El acceso con Google aún no está activado. Entra con tu correo y contraseña.";
  const { error } = await getClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/intranet" } });
  return error ? "No se pudo iniciar con Google. Intenta de nuevo o usa tu correo y contraseña." : "";
}

// ───────────── Doble factor (TOTP: Google Authenticator, Microsoft Authenticator, Authy…) ─────────────

/** Verifica el código de 6 dígitos al iniciar sesión. Al aceptarse, la sesión sube a aal2 y la app entra sola. */
export async function verifyMfa(code: string): Promise<string> {
  const db = getClient();
  const { data, error } = await db.auth.mfa.listFactors();
  const factor = data?.totp?.find((f) => f.status === "verified");
  if (error || !factor) return "No se encontró el doble factor de esta cuenta";
  const r = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\D/g, "") });
  if (r.error) return /rate|too many/i.test(r.error.message) ? "Demasiados intentos. Espera unos minutos" : "Código incorrecto o vencido";
  return "";
}

/** ¿Esta cuenta tiene el doble factor activo? Devuelve el id del factor verificado (o null). */
export async function mfaFactor(): Promise<string | null> {
  const { data } = await getClient().auth.mfa.listFactors();
  return data?.totp?.find((f) => f.status === "verified")?.id ?? null;
}

/** Empieza a activar el doble factor: devuelve el QR (SVG) y la clave para escribirla a mano en la app de códigos. */
export async function mfaEnroll(): Promise<{ id: string; qr: string; secret: string } | { error: string }> {
  const db = getClient();
  // Quita intentos anteriores sin terminar (si no, Supabase rechaza un nuevo factor con el mismo nombre).
  const { data: list } = await db.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.status !== "verified") await db.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: "DentAssist " + new Date().toISOString().slice(0, 10) });
  if (error || !data) return { error: "No se pudo iniciar la activación. Intenta de nuevo" };
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Confirma la activación con el primer código de la app. */
export async function mfaConfirm(factorId: string, code: string): Promise<string> {
  const { error } = await getClient().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, "") });
  return error ? "Código incorrecto. Revisa que la hora del celular sea automática" : "";
}

/** Desactiva el doble factor (Supabase lo permite solo con la sesión ya verificada con código). */
export async function mfaDisable(factorId: string): Promise<string> {
  const { error } = await getClient().auth.mfa.unenroll({ factorId });
  return error ? "No se pudo desactivar. Vuelve a iniciar sesión con tu código e intenta de nuevo" : "";
}
