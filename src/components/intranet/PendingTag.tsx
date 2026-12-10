"use client";
import { usePendingMarks } from "@/lib/backend/offline";

/** Marca pequeña en un registro hecho sin conexión: «Pendiente de enviar» o «No se pudo enviar». No muestra nada si está al día. */
export default function PendingTag({ store, id, dark }: { store: string; id: number | string; dark?: boolean }) {
  const mark = usePendingMarks()(store, id);
  if (!mark) return null;
  const failed = mark === "failed";
  return (
    <span title={failed ? "El servidor rechazó este cambio: revisa el aviso amarillo de arriba" : "Hecho sin conexión: se enviará al volver el internet"} style={{ display: "inline-block", marginLeft: 6, padding: "1px 8px", borderRadius: 999, fontSize: 11, fontWeight: 800, lineHeight: 1.5, whiteSpace: "nowrap", background: failed ? "var(--error-bg, #FDE8E6)" : "var(--warning-bg)", color: failed ? "var(--error-fg)" : "var(--warning-fg)", boxShadow: dark ? "0 0 0 1px rgba(255,255,255,.5)" : undefined }}>
      {failed ? "No se pudo enviar" : "Pendiente de enviar"}
    </span>
  );
}
