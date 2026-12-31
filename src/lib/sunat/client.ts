"use client";
import { getClient } from "../backend/client";
import { getCtx } from "../backend/sync";
import type { Customer, DocType, FreeCode, Item } from "./types";
import type { SessionGroup } from "../receipts";
import { EmitError, type EmitResult } from "./pending-core";

export type EmitResponse = EmitResult;

/** Datos de una entrega gratuita por cobro de S/ 0 (clave: id del cobro): motivo SUNAT y valor de mercado con IGV. */
export type FreeLines = Record<number, { code: FreeCode; refUnitPrice: number }>;

/** Líneas del comprobante a partir de los cobros vigentes de una cita; un cobro de S/ 0 va como entrega gratuita. */
export const itemsOf = (g: SessionGroup, free: FreeLines = {}): Item[] => g.lines.map((p) => ({ description: p.concept, qty: 1, unitPrice: p.amount, ...(p.amount === 0 && free[p.id] ? { free: free[p.id] } : {}) }));

/** Pide al servidor emitir un comprobante electrónico. Lanza EmitError (con el estado HTTP) si el servidor lo rechaza. `issuedAt`: instante del cobro hecho sin internet. */
export async function emitirPayload(p: { type: DocType; paymentNo: string; customer: Customer; items: Item[]; issuedAt?: string }): Promise<EmitResponse> {
  const ctx = getCtx();
  const { data } = await getClient().auth.getSession();
  if (!ctx || !data.session) throw new Error("Inicia sesión para emitir comprobantes");
  const res = await fetch("/api/sunat/emitir", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ clinicId: ctx.clinicId, ...p }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new EmitError(body.error ?? "No se pudo emitir el comprobante", res.status);
  return body as EmitResponse;
}

/** Pide al servidor emitir el comprobante electrónico de una sesión de cobro. */
export const emitirComprobante = (g: SessionGroup, type: DocType, customer: Customer, issuedAt?: string, free?: FreeLines): Promise<EmitResponse> => emitirPayload({ type, paymentNo: g.code, customer, items: itemsOf(g, free), ...(issuedAt ? { issuedAt } : {}) });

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

/** El comprobante aceptado que sigue vigente: no es nota y ninguna nota de crédito aceptada lo anula. */
export function vigente(docs: EmittedDoc[]): EmittedDoc | undefined {
  const ok = docs.filter((d) => d.status === "aceptado");
  const anulados = new Set(ok.filter((d) => d.doc_type === "07").map((d) => `${d.ref_serie}-${d.ref_numero}`));
  return ok.find((d) => d.doc_type !== "07" && !anulados.has(`${d.serie}-${d.numero}`));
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
