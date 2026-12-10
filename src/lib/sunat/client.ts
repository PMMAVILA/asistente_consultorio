"use client";
import { getClient } from "../backend/client";
import { getCtx } from "../backend/sync";
import type { Customer, DocType, Item } from "./types";
import type { SessionGroup } from "../receipts";

export interface EmitResponse { serie: string; numero: number; accepted: boolean; description: string }

/** Líneas del comprobante a partir de los cobros vigentes de una cita. */
export const itemsOf = (g: SessionGroup): Item[] => g.lines.map((p) => ({ description: p.concept, qty: 1, unitPrice: p.amount }));

/** Pide al servidor emitir el comprobante electrónico de una sesión de cobro. Lanza Error con el motivo si falla. */
export async function emitirComprobante(g: SessionGroup, type: DocType, customer: Customer): Promise<EmitResponse> {
  const ctx = getCtx();
  const { data } = await getClient().auth.getSession();
  if (!ctx || !data.session) throw new Error("Inicia sesión para emitir comprobantes");
  const res = await fetch("/api/sunat/emitir", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ clinicId: ctx.clinicId, type, paymentNo: g.code, customer, items: itemsOf(g) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "No se pudo emitir el comprobante");
  return body as EmitResponse;
}

/** Abre la representación impresa (con QR) en una ventana lista para imprimir. Devuelve false si el navegador bloqueó la ventana. */
export async function abrirComprobante(serie: string, numero: number): Promise<boolean> {
  const w = window.open("", "_blank");
  if (!w) return false;
  const ctx = getCtx();
  const { data } = await getClient().auth.getSession();
  const res = ctx && data.session ? await fetch(`/api/sunat/comprobante?clinicId=${ctx.clinicId}&serie=${serie}&numero=${numero}`, { headers: { Authorization: `Bearer ${data.session.access_token}` } }) : null;
  if (!res?.ok) { w.close(); throw new Error("No se pudo cargar el comprobante"); }
  w.document.write(await res.text());
  w.document.close();
  return true;
}

export interface EmittedDoc { serie: string; numero: number; doc_type: string; status: string; ref_serie?: string | null; ref_numero?: number | null }

/** Comprobantes (y notas) ya emitidos para una cita, del más antiguo al más reciente. */
export async function documentosDe(paymentNo: string): Promise<EmittedDoc[]> {
  const ctx = getCtx();
  if (!ctx) return [];
  const { data } = await getClient().from("sunat_documents").select("serie, numero, doc_type, status, ref_serie, ref_numero").eq("clinic_id", ctx.clinicId).eq("payment_no", paymentNo).order("created_at");
  return (data ?? []) as EmittedDoc[];
}

/** Anula un comprobante aceptado con una nota de crédito. */
export async function anularComprobante(serie: string, numero: number, description?: string): Promise<EmitResponse> {
  const ctx = getCtx();
  const { data } = await getClient().auth.getSession();
  if (!ctx || !data.session) throw new Error("Inicia sesión para anular comprobantes");
  const res = await fetch("/api/sunat/anular", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify({ clinicId: ctx.clinicId, serie, numero, description }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "No se pudo anular el comprobante");
  return body as EmitResponse;
}

export interface ConfigStatus {
  vaultReady: boolean;
  envFallback: boolean;
  stored: { ruc: string; razonSocial: string; nombreComercial: string; direccion: string; env: "beta" | "prod"; solUser: string; hasSolPass: boolean; hasCert: boolean; certSubject: string; certExpires: string | null };
}

async function authed(path: string, init?: RequestInit) {
  const ctx = getCtx();
  const { data } = await getClient().auth.getSession();
  if (!ctx || !data.session) throw new Error("Inicia sesión");
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(init?.method === "POST" ? path : `${path}${sep}clinicId=${ctx.clinicId}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "No se pudo completar la operación");
  return { body, clinicId: ctx.clinicId };
}

export const fetchConfigStatus = async () => (await authed("/api/sunat/config")).body as ConfigStatus;

/** Guarda una parte de la configuración de facturación (solo administrador). */
export async function saveConfig(part: Record<string, unknown>): Promise<void> {
  const ctx = getCtx();
  if (!ctx) throw new Error("Inicia sesión");
  await authed("/api/sunat/config", { method: "POST", body: JSON.stringify({ clinicId: ctx.clinicId, ...part }) });
}
