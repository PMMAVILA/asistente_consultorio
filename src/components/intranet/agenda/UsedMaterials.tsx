"use client";
import { limaDateOf } from "@/lib/reports";
import type { MatUse } from "@/lib/mod";

const money = (n: number) => "S/ " + n.toFixed(2);

/** Detalle de los materiales liquidados en una cita: qué salió del inventario, cuánto y a qué costo. */
export default function UsedMaterials({ used, onUndo }: { used: MatUse; onUndo?: () => void }) {
  const rows = used.lines.map((l) => ({ ...l, sub: Math.round(l.qty * (l.cost ?? 0) * 100) / 100 }));
  const total = Math.round(rows.reduce((n, r) => n + r.sub, 0) * 100) / 100;
  const cell: React.CSSProperties = { padding: "4px 6px", borderBottom: "1px solid var(--line)" };
  return (
    <div role="note" className="tnum" style={{ fontSize: 13, padding: "10px 12px", borderRadius: 10, background: "var(--surface-2, var(--brand-50))", color: "var(--ink-700)" }}>
      <div style={{ fontWeight: 800 }}>Materiales usados · salida de inventario</div>
      <div style={{ fontSize: 12, color: "var(--ink-500)", marginBottom: 6 }}>{used.service} · liquidado el {limaDateOf(used.at)}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr style={{ textAlign: "left", fontSize: 12, color: "var(--ink-500)" }}><th style={cell}>Material</th><th style={{ ...cell, textAlign: "right" }}>Cantidad</th><th style={{ ...cell, textAlign: "right" }}>Costo</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.invId}><td style={cell}>{r.n}</td><td style={{ ...cell, textAlign: "right" }}>{r.qty} {r.u}</td><td style={{ ...cell, textAlign: "right" }}>{r.cost ? money(r.sub) : "—"}</td></tr>)}</tbody>
        <tfoot><tr><td style={{ ...cell, fontWeight: 800 }} colSpan={2}>Costo total de la cita</td><td style={{ ...cell, textAlign: "right", fontWeight: 800 }}>{money(total)}</td></tr></tfoot>
      </table>
      {onUndo && <button type="button" onClick={onUndo} style={{ display: "block", marginTop: 6, cursor: "pointer", background: "transparent", border: 0, padding: 0, color: "var(--error-fg)", fontWeight: 700, fontSize: 12, fontFamily: "inherit" }}>Deshacer liquidación</button>}
    </div>
  );
}
