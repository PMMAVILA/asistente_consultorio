"use client";
import { useRef, useState } from "react";
import { btnOutline, btnPrimary } from "@/components/ui/kit";
import { COLOR_HEX, DEF, type Estado, type Kind, type Pt, colorOf, isUpperTooth, medir, simplificar, zonaComoForma, zonaDe } from "@/lib/odontogram-norma";
import { raices } from "./OdoChart";

const INK = "#1A1A1A";
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const path = (pts: Pt[], close = true) => pts.map((p, i) => `${i ? "L" : "M"} ${p[0]} ${p[1]}`).join(" ") + (close ? " Z" : "");

/**
 * Diente completo, con su raíz, ampliado para dibujar la lesión o la restauración con su forma (norma técnica):
 * arrastra el dedo o el mouse para dibujar, o toca una zona para rellenarla. Muestra de inmediato qué superficies toca y el tamaño.
 */
export default function OdoEditor({ num, kind, estado, onSave, onCancel }: { num: number; kind: Kind; estado: Estado; onSave: (d: { shapes?: Pt[][]; lines?: Pt[][] }) => void; onCancel: () => void }) {
  const def = DEF(kind), isLine = def.modo === "linea", up = isUpperTooth(num);
  const [shapes, setShapes] = useState<Pt[][]>([]);
  const [live, setLive] = useState<Pt[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const col = COLOR_HEX[colorOf({ kind, estado })];
  const toDoc = (e: React.PointerEvent): Pt => {
    const el = svg.current!, pt = el.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(el.getScreenCTM()!.inverse());
    return isLine ? [clamp(q.x, -5, 105), clamp(q.y, up ? -110 : -5, up ? 105 : 210)] : [clamp(q.x, 0, 100), clamp(q.y, 0, 100)];
  };
  const down = (e: React.PointerEvent) => {
    const p = toDoc(e);
    if (!isLine && !(p[1] >= 0 && p[1] <= 100)) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setLive([p]);
  };
  const move = (e: React.PointerEvent) => { if (live) setLive((l) => (l ? [...l, toDoc(e)] : l)); };
  const upEv = () => {
    if (!live) return;
    const pts = simplificar(live);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (isLine) { if (pts.length >= 2 && size >= 6) setShapes((s) => [...s, pts]); }
    else if (size < 6) { const z = zonaDe(live[0][0], live[0][1]); if (z) setShapes((s) => [...s, zonaComoForma(z)]); } // un toque rellena la zona
    else if (pts.length >= 3) setShapes((s) => [...s, pts]);
    setLive(null);
  };
  const m = !isLine && shapes.length ? medir(shapes, num) : null;
  const vbY = up ? -112 : -8;
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start", padding: 14, borderRadius: 14, boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
      <svg ref={svg} viewBox={`-8 ${vbY} 116 220`} role="img" aria-label={`Diente ${num}: dibuja aquí`} onPointerDown={down} onPointerMove={move} onPointerUp={upEv} onPointerCancel={upEv}
        style={{ width: 220, maxWidth: "100%", height: "auto", background: "#fff", borderRadius: 12, touchAction: "none", cursor: "crosshair", flexShrink: 0 }}>
        {raices(num).map((d, i) => <path key={i} d={d} transform={up ? undefined : "translate(0 100) scale(1 -1)"} fill="#fff" stroke={INK} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />)}
        <rect x={0} y={0} width={100} height={100} rx={8} fill="#fff" stroke={INK} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        <rect x={30} y={30} width={40} height={40} fill="none" stroke={INK} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {[[0, 0, 30, 30], [100, 0, 70, 30], [0, 100, 30, 70], [100, 100, 70, 70]].map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={INK} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {shapes.map((s, i) => (isLine ? <path key={i} d={path(s, false)} fill="none" stroke={col} strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : kind === "restauracion_temporal" ? <path key={i} d={path(s)} fill="none" stroke={col} strokeWidth={3} vectorEffect="non-scaling-stroke" /> : <path key={i} d={path(s)} fill={col} fillOpacity={0.95} stroke={col} vectorEffect="non-scaling-stroke" />))}
        {live && live.length > 1 && <path d={path(live, false)} fill="none" stroke={col} strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 10 }}>
        <b style={{ fontSize: 15 }}>Diente {num} · {def.label}{def.color === "estado" ? (estado === "malo" ? " en mal estado (rojo)" : " en buen estado (azul)") : ""}</b>
        <span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>{isLine ? "Arrastra para trazar la línea en el sentido de la fractura (corona y/o raíz)." : "Arrastra para dibujar la forma exacta. Un toque rellena la zona completa. Puedes hacer varios trazos."}</span>
        {m && (
          <div role="status" className="tnum" style={{ padding: "10px 12px", borderRadius: 12, background: "var(--brand-50)", fontSize: 14, lineHeight: 1.5 }}>
            <b>{m.clase ? `Tamaño: ${m.clase}` : "Aún no toca ninguna superficie"}</b>
            <div style={{ color: "var(--ink-500)", fontSize: 13 }}>{m.superficies.length ? `Superficies: ${m.superficies.join(", ")} · ${m.pct} % de la corona` : "Dibuja dentro de la corona."}</div>
            <div style={{ color: "var(--ink-500)", fontSize: 12 }}>1 superficie = simple · 2 = compuesta · 3 o más = compleja</div>
          </div>
        )}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={!shapes.length} onClick={() => setShapes((s) => s.slice(0, -1))} style={btnOutline}>Deshacer trazo</button>
          <button type="button" disabled={!shapes.length} onClick={() => setShapes([])} style={btnOutline}>Borrar dibujo</button>
          <button type="button" onClick={onCancel} style={btnOutline}>Cancelar</button>
          <button type="button" disabled={!shapes.length} onClick={() => onSave(isLine ? { lines: shapes } : { shapes })} style={btnPrimary(shapes.length > 0)}>Guardar hallazgo</button>
        </div>
      </div>
    </div>
  );
}
