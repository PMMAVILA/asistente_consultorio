"use client";
import { useOffline } from "@/lib/backend/offline";

const fmt = (iso: string) => new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** Aviso fijo cuando no hay internet (se muestra la última copia guardada en el equipo) y, un momento, al recuperarse. */
export default function OfflineBanner() {
  const { offline, savedAt, back } = useOffline();
  if (!offline && !back) return null;
  return (
    <div role="status" aria-live="polite" style={{ position: "sticky", top: 0, zIndex: 20, margin: "0 0 12px", padding: "10px 14px", borderRadius: 12, fontSize: 14, fontWeight: 600, lineHeight: 1.45, background: offline ? "var(--warning-bg)" : "var(--success-bg, #E6F7EF)", color: offline ? "var(--warning-fg)" : "var(--success-fg, #00704A)" }}>
      {offline
        ? <>Sin conexión a internet{savedAt ? ` · mostrando la copia del ${fmt(savedAt)}` : ""}. Por ahora solo puedes consultar: los cambios no se guardan.</>
        : <>Conexión restablecida · actualizando los datos…</>}
    </div>
  );
}
