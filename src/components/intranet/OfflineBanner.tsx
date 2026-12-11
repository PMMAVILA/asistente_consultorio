"use client";
import { useOffline } from "@/lib/backend/offline";
import { discardFailed, retryQueue } from "@/lib/backend/sync";

const fmt = (iso: string) => new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** Aviso fijo cuando no hay internet (se muestra la última copia guardada en el equipo) y, un momento, al recuperarse. */
const btn: React.CSSProperties = { all: "unset", cursor: "pointer", fontWeight: 800, textDecoration: "underline", padding: "4px 6px" };

export default function OfflineBanner() {
  const { offline, savedAt, back, queued, failed } = useOffline();
  if (!offline && !back && !queued) return null;
  const warn = offline || failed > 0;
  const pend = queued - failed;
  return (
    <div role="status" aria-live="polite" style={{ position: "sticky", top: 0, zIndex: 20, margin: "0 0 12px", padding: "10px 14px", borderRadius: 12, fontSize: 14, fontWeight: 600, lineHeight: 1.5, background: warn ? "var(--warning-bg)" : "var(--success-bg, #E6F7EF)", color: warn ? "var(--warning-fg)" : "var(--success-fg, #00704A)" }}>
      {offline
        ? <>Sin conexión a internet{savedAt ? ` · mostrando la copia del ${fmt(savedAt)}` : ""}. Puedes registrar notas clínicas y cobros: quedan guardados en este equipo y se envían al volver el internet. Lo demás es solo consulta.{pend > 0 ? ` · ${pend} ${pend === 1 ? "cambio pendiente" : "cambios pendientes"} de enviar.` : ""}</>
        : back || pend > 0
          ? <>{back ? "Conexión restablecida" : "Enviando cambios"}{pend > 0 ? ` · enviando ${pend} ${pend === 1 ? "cambio hecho" : "cambios hechos"} sin conexión…` : " · actualizando los datos…"}</>
          : null}
      {failed > 0 && (
        <div>
          {failed === 1 ? "Un cambio hecho sin conexión no se pudo enviar" : `${failed} cambios hechos sin conexión no se pudieron enviar`} (por ejemplo, un número de comprobante o un horario que otra persona ya usó).{" "}
          <button type="button" style={btn} onClick={() => void retryQueue()}>Reintentar</button>
          <button type="button" style={btn} onClick={() => { if (window.confirm("¿Descartar los cambios que no se pudieron enviar? Se perderán y se recargarán los datos del servidor.")) void discardFailed(); }}>Descartar</button>
        </div>
      )}
    </div>
  );
}
