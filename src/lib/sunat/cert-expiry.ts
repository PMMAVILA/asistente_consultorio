/** Aviso por vencimiento del certificado digital: 90 días antes es «pronto», 30 días antes «urgente», y vencido. */
export interface CertExpiry { days: number; level: "pronto" | "urgente" | "vencido"; expires: string }

export function certExpiry(expires: string | null | undefined, now = Date.now()): CertExpiry | null {
  if (!expires) return null;
  const t = Date.parse(expires);
  if (!Number.isFinite(t)) return null;
  const days = Math.ceil((t - now) / 86_400_000);
  const level = days < 0 ? "vencido" : days <= 30 ? "urgente" : days <= 90 ? "pronto" : null;
  return level ? { days, level, expires } : null;
}

/** Texto del aviso, con la fecha en hora de Lima (dd/mm/aaaa). */
export function certExpiryText(c: CertExpiry): { title: string; sub: string } {
  const d = new Date(Date.parse(c.expires) - 5 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");
  if (c.level === "vencido") return { title: `El certificado digital de SUNAT venció el ${d}`, sub: "No se pueden emitir comprobantes hasta renovarlo: tramita uno nuevo en SOL y súbelo en Configuración → Facturación SUNAT" };
  const n = c.days === 1 ? "1 día" : `${c.days} días`;
  return { title: `El certificado digital de SUNAT vence en ${n} (${d})`, sub: "Renuévalo en SOL (Certificado Digital Tributario) y súbelo en Configuración → Facturación SUNAT antes de esa fecha" };
}
