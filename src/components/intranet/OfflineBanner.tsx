"use client";
import { useOffline } from "@/lib/backend/offline";
import { discardFailed, dismissConflicts, retryQueue } from "@/lib/backend/sync";
import { retryPendingEmissions, usePendingEmissions } from "@/lib/sunat/pending";

const fmt = (iso: string) => new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** Aviso fijo cuando no hay internet (se muestra la última copia guardada en el equipo) y, un momento, al recuperarse. */
const btn: React.CSSProperties = { all: "unset", cursor: "pointer", fontWeight: 800, textDecoration: "underline", padding: "4px 6px" };

export default function OfflineBanner() {
  const { offline, savedAt, back, queued, failed, conflicts } = useOffline();
  const emis = usePendingEmissions();
  const toEmit = emis.filter((e) => !e.error).length;
  const emisFailed = emis.filter((e) => e.error).length;
  if (!offline && !back && !queued && !emis.length && !conflicts) return null;
  const warn = offline || failed > 0 || emisFailed > 0 || conflicts > 0;
  const pend = queued - failed;
  return (
    <div role="status" aria-live="polite" style={{ position: "sticky", top: 0, zIndex: 20, margin: "0 0 12px", padding: "10px 14px", borderRadius: 12, fontSize: 14, fontWeight: 600, lineHeight: 1.5, background: warn ? "var(--warning-bg)" : "var(--success-bg, #E6F7EF)", color: warn ? "var(--warning-fg)" : "var(--success-fg, #00704A)" }}>
      {offline
        ? <>Sin conexión a internet{savedAt ? ` · mostrando la copia del ${fmt(savedAt)}` : ""}. Puedes registrar notas clínicas y cobros: quedan guardados en este equipo y se envían al volver el internet. Lo demás es solo consulta.{pend > 0 ? ` · ${pend} ${pend === 1 ? "cambio pendiente" : "cambios pendientes"} de enviar.` : ""}</>
        : back || pend > 0
          ? <>{back ? "Conexión restablecida" : "Enviando cambios"}{pend > 0 ? ` · enviando ${pend} ${pend === 1 ? "cambio hecho" : "cambios hechos"} sin conexión…` : " · actualizando los datos…"}</>
          : null}
      {conflicts > 0 && (
        <div>
          Al enviar lo hecho sin conexión, {conflicts === 1 ? "se reemplazó un cambio" : `se reemplazaron ${conflicts} cambios`} que otra persona había hecho en los mismos registros (gana lo último enviado). Se guardó una copia de lo reemplazado en este equipo.{" "}
          <button type="button" style={btn} onClick={() => void dismissConflicts()}>Entendido</button>
        </div>
      )}
      {toEmit > 0 && <div>{toEmit} {toEmit === 1 ? "comprobante electrónico por emitir" : "comprobantes electrónicos por emitir"}{offline ? " al volver el internet." : "…"}</div>}
      {emisFailed > 0 && <div>{emisFailed === 1 ? "Un comprobante pendiente no se pudo emitir" : `${emisFailed} comprobantes pendientes no se pudieron emitir`} (revísalo en la cita). <button type="button" style={btn} onClick={() => void retryPendingEmissions()}>Reintentar</button></div>}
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
