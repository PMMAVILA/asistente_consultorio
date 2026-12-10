"use client";
import { useRef, useState } from "react";
import { labelShort } from "@/lib/dates";
import { money0 } from "@/lib/mod";
import { paymentsStore } from "@/lib/payments";
import { limaDateOf } from "@/lib/reports";
import { type Conciliacion, conciliar, parseSireVentas } from "@/lib/sire-ventas";
import { todayISO } from "@/lib/dates";
import { Actions, SheetSub } from "./kit";

/** Compara las ventas del SIRE (propuesta RVIE descargada de SOL) con los cobros de la plataforma, día por día. */
export function ConciliarSire() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [res, setRes] = useState<Conciliacion | null>(null);

  async function read(f: File) {
    setFile(f.name);
    const p = parseSireVentas(await f.text(), todayISO());
    setErrors(p.errors); setSkipped(p.skipped.length);
    setRes(p.rows.length ? conciliar(p.rows, paymentsStore.get(), limaDateOf, p.period) : null);
    if (input.current) input.current.value = "";
  }
  const off = res?.days.filter((d) => Math.abs(d.diff) >= 0.005) ?? [];

  return (
    <>
      <SheetSub sub="En SOL entra a SIRE › Ventas e ingresos › Propuesta del RVIE, descarga el archivo del mes y súbelo aquí. Se compara lo emitido ante SUNAT con lo cobrado en la plataforma (cobros no anulados)." />
      <input ref={input} type="file" accept=".txt,.csv,.tsv,text/plain" aria-label="Archivo de propuesta SIRE ventas" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      <Actions items={[{ t: file ? `Cambiar archivo (${file})` : "Elegir archivo de la propuesta", kind: res ? "" : "p", icon: "upload", run: () => input.current?.click() }]} />
      {errors.length > 0 && <div role="alert" style={{ fontSize: 13, lineHeight: 1.5, padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)" }}>{errors.map((e) => <div key={e}>· {e}</div>)}</div>}
      {res && (
        <>
          <div role="status" className="tnum" style={{ display: "grid", gap: 4, fontSize: 14 }}>
            <b>Mes {res.month.slice(5)}/{res.month.slice(0, 4)}</b>
            <span>Emitido según SUNAT: <b>{money0(res.sire)}</b></span>
            <span>Cobrado en la plataforma: <b>{money0(res.plataforma)}</b></span>
            <span style={{ color: Math.abs(res.diff) < 0.005 ? "var(--success-fg, inherit)" : "var(--warning-fg)" }}>Diferencia: <b>{money0(res.diff)}</b> {Math.abs(res.diff) < 0.005 ? "· cuadra" : res.diff > 0 ? "· hay cobros sin comprobante ante SUNAT" : "· hay comprobantes sin cobro registrado"}</span>
          </div>
          {off.length > 0 ? (
            <div style={{ maxHeight: 320, overflow: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              <b style={{ fontSize: 13 }}>Días que no cuadran ({off.length})</b>
              {off.map((d) => (
                <div key={d.date} className="tnum" style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 10px", borderRadius: 10, boxShadow: "inset 0 0 0 1px var(--line)", fontSize: 13 }}>
                  <span>{labelShort(d.date)}<span style={{ display: "block", fontSize: 12, color: "var(--ink-500)" }}>SUNAT {money0(d.sire)} ({d.docs} comp.) · plataforma {money0(d.plataforma)}</span></span>
                  <b style={{ whiteSpace: "nowrap", color: d.diff > 0 ? "var(--warning-fg)" : "var(--error-fg)" }}>{d.diff > 0 ? "+" : ""}{money0(d.diff)}</b>
                </div>
              ))}
            </div>
          ) : <div style={{ fontSize: 13 }}>Todos los días cuadran.</div>}
          {skipped > 0 && <div style={{ fontSize: 12, color: "var(--ink-500)" }}>{skipped} filas del archivo se omitieron por datos incompletos.</div>}
        </>
      )}
    </>
  );
}
