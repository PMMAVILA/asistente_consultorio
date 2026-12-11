"use client";
import { useEffect, useState } from "react";
import { isRemote } from "../backend/config";
import { fetchConfigStatus } from "./client";
import { type CertExpiry, certExpiry } from "./cert-expiry";

let cache: { at: number; expires: string | null } | null = null;
let inflight: Promise<string | null> | null = null;
const TTL = 30 * 60_000;

/** Fecha de vencimiento del certificado guardado, con un caché corto para no consultar desde cada pantalla. */
async function expiresOnce(): Promise<string | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.expires;
  inflight ??= fetchConfigStatus().then((s) => { cache = { at: Date.now(), expires: s.stored.hasCert ? s.stored.certExpires : null }; return cache.expires; }).finally(() => { inflight = null; });
  return inflight;
}

/** Aviso al administrador cuando el certificado de SUNAT está por vencer o ya venció (null si no hay nada que avisar). */
export function useCertAlert(isAdmin: boolean): CertExpiry | null {
  const [exp, setExp] = useState<string | null>(null);
  useEffect(() => {
    if (!isRemote || !isAdmin) return;
    let alive = true;
    const run = () => expiresOnce().then((e) => { if (alive) setExp(e); }).catch(() => {});
    void run();
    const t = setInterval(run, TTL);
    return () => { alive = false; clearInterval(t); };
  }, [isAdmin]);
  return certExpiry(exp);
}
