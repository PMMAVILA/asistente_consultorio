"use client";
import { useRef, useState } from "react";
import { EXPENSE_CATEGORIES, expensesStore, importSireRows } from "@/lib/expenses";
import { money0 } from "@/lib/mod";
import { PAY_METHODS, type PayMethod } from "@/lib/payments";
import { parseSire, type SireResult } from "@/lib/sire-compras";
import { toast } from "@/lib/toast";
import { Actions, ChipField, ListField, SheetSub } from "./kit";

/** Importa la propuesta de compras del SIRE (archivo descargado de SOL) a Egresos, sin repetir comprobantes. */
export function ImportSire({ onDone, by }: { onDone: () => void; by?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [res, setRes] = useState<SireResult | null>(null);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [cat, setCat] = useState<string[]>(["Otros servicios"]);
  const [method, setMethod] = useState<PayMethod>("Transferencia");
  const [err, setErr] = useState("");

  async function read(f: File) {
    setFile(f.name); setErr(""); setOff(new Set());
    try {
      const text = await f.text();
      setRes(parseSire(text, expensesStore.get()));
    } catch { setRes({ rows: [], skipped: [], errors: ["No pude leer el archivo."], period: "" }); }
    if (input.current) input.current.value = "";
  }

  const rows = res?.rows ?? [];
  const pick = rows.filter((r) => !r.dup && !off.has(r.line));
  const total = pick.reduce((s, r) => s + r.amount, 0);
  const toggle = (n: number) => setOff((o) => { const x = new Set(o); if (x.has(n)) x.delete(n); else x.add(n); return x; });

  function run() {
    try {
      const n = importSireRows(pick, { category: cat[0] ?? "Otros servicios", method, ...(by ? { by } : {}) });
      toast(`${n} compras importadas del SIRE · ${money0(total)}`);
      onDone();
    } catch (x) { setErr(x instanceof Error ? x.message : "No se pudo importar"); }
  }

  return (
    <>
      <SheetSub sub="En SOL entra a SIRE › Compras › Propuesta del RCE, descarga el archivo del periodo y súbelo aquí tal cual (.txt o .csv). Los comprobantes que ya están en Egresos se omiten." />
      <input ref={input} type="file" accept=".txt,.csv,.tsv,text/plain" aria-label="Archivo de propuesta SIRE" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      <Actions items={[{ t: file ? `Cambiar archivo (${file})` : "Elegir archivo de la propuesta", kind: res ? "" : "p", icon: "upload", run: () => input.current?.click() }]} />
      {res && res.errors.length > 0 && <div role="alert" style={{ fontSize: 13, lineHeight: 1.5, padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)" }}>{res.errors.map((e) => <div key={e}>· {e}</div>)}</div>}
      {rows.length > 0 && (
        <>
          <div role="status" style={{ fontSize: 14, fontWeight: 700 }}>{res?.period ? `Periodo ${res.period.slice(4)}/${res.period.slice(0, 4)} · ` : ""}{rows.length} comprobantes: {rows.filter((r) => r.dup).length} ya registrados · {pick.length} por importar ({money0(total)})</div>
          <div style={{ maxHeight: 320, overflow: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
            {rows.map((r) => (
              <label key={r.line} className="tnum" style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 10px", borderRadius: 10, boxShadow: "inset 0 0 0 1px var(--line)", fontSize: 13, opacity: r.dup ? 0.55 : 1 }}>
                <input type="checkbox" disabled={r.dup} checked={!r.dup && !off.has(r.line)} onChange={() => toggle(r.line)} aria-label={`Importar ${r.docNo}`} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b>{r.supplier}</b>
                  <span style={{ display: "block", color: "var(--ink-500)", fontSize: 12 }}>{r.date} · {r.docType} {r.docNo}{r.dup ? " · ya registrada" : ""}{r.notes.length ? ` · ${r.notes.join("; ")}` : ""}</span>
                </span>
                <b style={{ whiteSpace: "nowrap" }}>{money0(r.amount)}</b>
              </label>
            ))}
          </div>
          <ListField label="Categoría para todas (puedes reclasificar después)" items={EXPENSE_CATEGORIES.map((c) => ({ v: c, t: c }))} value={cat} onChange={setCat} />
          <ChipField label="Método de pago" value={method} options={PAY_METHODS} onChange={setMethod} />
          {err && <div role="alert" style={{ color: "var(--error-fg)", fontSize: 13 }}>{err}</div>}
          <Actions items={[{ t: `Importar ${pick.length} compras`, kind: "p", icon: "check", run: pick.length ? run : () => setErr("No hay comprobantes nuevos por importar") }]} />
        </>
      )}
      {res && res.skipped.length > 0 && (
        <details style={{ fontSize: 12, color: "var(--ink-500)" }}>
          <summary style={{ cursor: "pointer" }}>{res.skipped.length} filas omitidas</summary>
          {res.skipped.map((s) => <div key={s.line}>Fila {s.line}: {s.why}</div>)}
        </details>
      )}
    </>
  );
}
