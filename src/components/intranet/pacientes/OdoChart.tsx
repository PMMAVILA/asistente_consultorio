"use client";
import { COLOR_HEX, type Finding, PERM_LOW, PERM_UP, type Pt, TEMP_LOW, TEMP_UP, colorOf, columnOf, isTemp, isUpperTooth, recuadros } from "@/lib/odontogram-norma";

/** Esquema del odontograma de la norma (gráfico en negro; hallazgos solo en rojo y azul). Se usa en pantalla e impresión. */
export const CW = 44, GAP = 10, X0 = 14, BOX = 20, TOTAL_W = X0 * 2 + 16 * CW + GAP, TOTAL_H = 458;
const INK = "#1A1A1A";

interface Geo { x: number; cx: number; up: boolean; temp: boolean; S: number; crownY: number; apexY: number; rootLen: number; numY: number; occY: number }
/** Posición de cada pieza en el esquema. */
export function geo(n: number): Geo {
  const temp = isTemp(n), up = isUpperTooth(n), col = columnOf(n);
  const x = X0 + col * CW + (col >= 8 ? GAP : 0), S = temp ? 24 : 34, rootLen = temp ? 24 : 36;
  const crownY = up ? (temp ? 182 : 116) : temp ? 244 : 300;
  const apexY = up ? crownY - rootLen : crownY + S + rootLen;
  const numY = up ? (temp ? 218 : 76) : temp ? 238 : 384;
  const occY = up ? crownY + S : crownY; // lado del diente que mira al plano oclusal
  return { x, cx: x + CW / 2, up, temp, S, crownY, apexY, rootLen, numY, occY };
}

/** Raíces (en el espacio del diente, apuntando hacia arriba: y negativo). */
export function raices(n: number): string[] {
  const d = n % 10, up = isUpperTooth(n), temp = isTemp(n), R = 105;
  const cone = (x0: number, x1: number, tip: number) => `M ${x0} 0 L ${tip} ${-R} L ${x1} 0 Z`;
  if (d <= 3) return [cone(24, 76, 50)];
  const molar = temp ? d >= 4 : d >= 6;
  if (molar) return up ? [cone(6, 36, 20), cone(36, 64, 50), cone(64, 94, 80)] : [cone(8, 48, 28), cone(52, 92, 72)];
  return up && d === 4 ? [cone(16, 48, 30), cone(52, 84, 70)] : [cone(24, 76, 50)];
}

const mirror = (p: Pt, up: boolean): Pt => (up ? p : [p[0], 100 - p[1]]);
const path = (pts: Pt[], close = true) => pts.map((p, i) => `${i ? "L" : "M"} ${p[0]} ${p[1]}`).join(" ") + (close ? " Z" : "");

function Tooth({ n, items, sel }: { n: number; items: Finding[]; sel: boolean }) {
  const g = geo(n), k = g.S / 100;
  const mine = items.filter((f) => f.teeth[0] === n);
  const aus = mine.some((f) => f.kind === "ausente");
  return (
    <g transform={`translate(${g.x + (CW - g.S) / 2} ${g.crownY}) scale(${k})`} style={{ pointerEvents: "none" }}>
      {raices(n).map((d, i) => (g.up ? <path key={i} d={d} fill="#fff" stroke={INK} strokeWidth={1.2} vectorEffect="non-scaling-stroke" /> : <path key={i} d={d} transform="translate(0 100) scale(1 -1)" fill="#fff" stroke={INK} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />))}
      <rect x={0} y={0} width={100} height={100} rx={10} fill="#fff" stroke={INK} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      <rect x={30} y={30} width={40} height={40} fill="none" stroke={INK} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      {[[0, 0, 30, 30], [100, 0, 70, 30], [0, 100, 30, 70], [100, 100, 70, 70]].map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={INK} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />)}
      {mine.map((f) => {
        const col = COLOR_HEX[colorOf(f)];
        const kind = f.kind;
        if (kind === "caries" || kind === "restauracion") return f.shapes?.map((s, i) => <path key={f.id + i} d={path(s)} fill={col} fillOpacity={0.95} stroke={col} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />);
        if (kind === "restauracion_temporal") return f.shapes?.map((s, i) => <path key={f.id + i} d={path(s)} fill="none" stroke={col} strokeWidth={2} vectorEffect="non-scaling-stroke" />);
        if (kind === "fractura") return f.lines?.map((l, i) => <path key={f.id + i} d={path(l, false)} fill="none" stroke={col} strokeWidth={2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />);
        if (kind === "corona_definitiva" || kind === "corona_temporal") return <circle key={f.id} cx={50} cy={50} r={60} fill="none" stroke={col} strokeWidth={2.4} vectorEffect="non-scaling-stroke" />;
        if (kind === "tratamiento_pulpar") { const [a, b] = [mirror([50, 0], g.up), mirror([50, -100], g.up)]; return <line key={f.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={col} strokeWidth={3} vectorEffect="non-scaling-stroke" />; }
        if (kind === "remanente_radicular") { const p = mirror([50, -55], g.up); return <text key={f.id} x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="middle" fontSize={44} fontWeight={800} fill={col}>RR</text>; }
        return null;
      })}
      {aus && (g.up
        ? <><line x1={-4} y1={-108} x2={104} y2={104} stroke={COLOR_HEX.azul} strokeWidth={2.4} vectorEffect="non-scaling-stroke" /><line x1={104} y1={-108} x2={-4} y2={104} stroke={COLOR_HEX.azul} strokeWidth={2.4} vectorEffect="non-scaling-stroke" /></>
        : <><line x1={-4} y1={-4} x2={104} y2={208} stroke={COLOR_HEX.azul} strokeWidth={2.4} vectorEffect="non-scaling-stroke" /><line x1={104} y1={-4} x2={-4} y2={208} stroke={COLOR_HEX.azul} strokeWidth={2.4} vectorEffect="non-scaling-stroke" /></>)}
      {sel && <rect x={-8} y={g.up ? -112 : -8} width={116} height={g.up ? 224 : 224} fill="none" stroke="#10B981" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
    </g>
  );
}

/** Decoraciones fuera del diente: sobre el número, entre piezas, a nivel de ápices o de coronas. */
function Overlays({ items }: { items: Finding[] }) {
  const els: React.ReactNode[] = [];
  for (const f of items) {
    const col = COLOR_HEX[colorOf(f)];
    const [a, b] = [f.teeth[0], f.teeth[1] ?? f.teeth[0]];
    const ga = geo(a), gb = geo(b);
    const st = { fill: "none", stroke: col, strokeWidth: 1.8, strokeLinecap: "round" as const };
    const key = f.id;
    switch (f.kind) {
      case "clavija": els.push(<path key={key} d={`M ${ga.cx} ${ga.numY - 15} L ${ga.cx + 12} ${ga.numY + 5} L ${ga.cx - 12} ${ga.numY + 5} Z`} {...st} />); break;
      case "en_erupcion": {
        // zig-zag desde la raíz hasta la corona, con la flecha en la punta (hacia el plano oclusal)
        const y0 = ga.up ? ga.apexY + 8 : ga.apexY - 8, y1 = ga.up ? ga.crownY + ga.S * 0.8 : ga.crownY + ga.S * 0.2, sg = y1 > y0 ? 1 : -1;
        const n = 6, pts = Array.from({ length: n + 1 }, (_, i) => `${ga.cx + (i === n ? 0 : i % 2 ? 6 : -6)} ${y0 + ((y1 - y0) * i) / n}`);
        els.push(<g key={key}><path d={`M ${pts.join(" L ")}`} {...st} strokeLinejoin="round" /><path d={`M ${ga.cx - 7} ${y1 - sg * 10} L ${ga.cx} ${y1} L ${ga.cx + 7} ${y1 - sg * 10}`} {...st} strokeWidth={2.4} /></g>);
        break;
      }
      case "extruido": case "intruido": {
        // la flecha va junto al plano oclusal: hacia él si está extruido, hacia el ápice si está intruido
        const sg = (f.kind === "extruido" ? 1 : -1) * (ga.up ? 1 : -1);
        const y0 = ga.up ? ga.occY + 6 : ga.occY - 6, tip = y0 + sg * 20;
        els.push(<g key={key}><line x1={ga.cx} y1={y0} x2={ga.cx} y2={tip} {...st} /><path d={`M ${ga.cx - 5} ${tip - sg * 6} L ${ga.cx} ${tip} L ${ga.cx + 5} ${tip - sg * 6}`} {...st} /></g>);
        break;
      }
      case "migracion": { const d = f.dir ?? 1, y = ga.up ? ga.occY + 8 : ga.occY - 8; els.push(<g key={key}><line x1={ga.cx - 14 * d} y1={y} x2={ga.cx + 14 * d} y2={y} {...st} /><path d={`M ${ga.cx + 14 * d - 6 * d} ${y - 5} L ${ga.cx + 14 * d} ${y} L ${ga.cx + 14 * d - 6 * d} ${y + 5}`} {...st} /></g>); break; }
      case "giroversion": { const d = f.dir ?? 1, y = ga.up ? ga.occY + 12 : ga.occY - 12; els.push(<g key={key}><path d={`M ${ga.cx - 12 * d} ${y} Q ${ga.cx} ${y + (ga.up ? 14 : -14)} ${ga.cx + 12 * d} ${y}`} {...st} /><path d={`M ${ga.cx + 12 * d - 5 * d} ${y - 4} L ${ga.cx + 12 * d} ${y} L ${ga.cx + 12 * d - 4 * d} ${y + 5}`} {...st} /></g>); break; }
      case "diastema": { const x = (ga.cx + gb.cx) / 2, y = ga.crownY + ga.S / 2; els.push(<text key={key} x={x} y={y + 6} textAnchor="middle" fontSize={20} fontWeight={800} fill={col}>)(</text>); break; }
      case "geminacion": els.push(<g key={key}><ellipse cx={(ga.cx * 2 + gb.cx) / 3} cy={ga.numY - 4} rx={17} ry={11} {...st} /><ellipse cx={(ga.cx + gb.cx * 2) / 3} cy={ga.numY - 4} rx={17} ry={11} {...st} /></g>); break;
      case "transposicion": { const y = ga.numY - 14; els.push(<g key={key}><path d={`M ${ga.cx} ${y + 8} Q ${(ga.cx + gb.cx) / 2} ${y - 12} ${gb.cx} ${y + 8}`} {...st} /><path d={`M ${gb.cx} ${y + 14} Q ${(ga.cx + gb.cx) / 2} ${y + 34} ${ga.cx} ${y + 14}`} {...st} /></g>); break; }
      case "supernumerario": { const x = (ga.cx + gb.cx) / 2, y = ga.apexY + (ga.up ? -2 : 2); els.push(<g key={key}><circle cx={x} cy={y} r={9} {...st} /><text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill={col}>S</text></g>); break; }
      case "puente": {
        // una sola línea que une las piezas por el lado del plano oclusal, con extremos que bajan hasta la corona de la primera y la última
        const ts = [...f.teeth].sort((x, y) => geo(x).cx - geo(y).cx), g0 = geo(ts[0]), g1 = geo(ts[ts.length - 1]);
        const yL = g0.up ? g0.occY + 7 : g0.occY - 7;
        els.push(<path key={key} d={`M ${g0.cx} ${g0.occY} L ${g0.cx} ${yL} L ${g1.cx} ${yL} L ${g1.cx} ${g1.occY}`} {...st} strokeWidth={2.2} strokeLinejoin="round" />);
        break;
      }
      case "aparato_fijo": case "aparato_removible": case "protesis_removible": {
        const [lo, hi] = [Math.min(ga.cx, gb.cx), Math.max(ga.cx, gb.cx)], y = ga.up ? ga.apexY - 4 : ga.apexY + 4;
        if (f.kind === "aparato_fijo") els.push(<g key={key}>{[lo, hi].map((x, i) => <g key={i}><rect x={x - 6} y={y - 6} width={12} height={12} {...st} /><path d={`M ${x - 3} ${y} H ${x + 3} M ${x} ${y - 3} V ${y + 3}`} {...st} strokeWidth={1.2} /></g>)}<line x1={lo + 6} y1={y} x2={hi - 6} y2={y} {...st} /></g>);
        else if (f.kind === "aparato_removible") { const pts: string[] = []; for (let x = lo, i = 0; x <= hi; x += 5, i++) pts.push(`${x} ${y + (i % 2 ? 4 : -4)}`); els.push(<path key={key} d={`M ${pts.join(" L ")}`} {...st} />); }
        else els.push(<g key={key}><line x1={lo - 14} y1={y - 2.5} x2={hi + 14} y2={y - 2.5} {...st} /><line x1={lo - 14} y1={y + 2.5} x2={hi + 14} y2={y + 2.5} {...st} /></g>);
        break;
      }
      case "protesis_total": case "edentulo_total": {
        const arr = ga.up ? PERM_UP : PERM_LOW, lo = geo(arr[0]).x + 2, hi = geo(arr[15]).x + CW - 2, y = ga.crownY + ga.S / 2;
        els.push(<g key={key}><line x1={lo} y1={y - (f.kind === "protesis_total" ? 2.5 : 0)} x2={hi} y2={y - (f.kind === "protesis_total" ? 2.5 : 0)} {...st} />{f.kind === "protesis_total" && <line x1={lo} y1={y + 2.5} x2={hi} y2={y + 2.5} {...st} />}</g>);
        break;
      }
      default: break;
    }
  }
  return <>{els}</>;
}

/** Ventanas para pantallas pequeñas: el mismo esquema de la norma, recortado a un lado de un maxilar (8 piezas permanentes y sus temporales). */
export type Vista = "todo" | "sd" | "si" | "id" | "ii";
export const VISTAS: { k: Vista; t: string; r: string }[] = [
  { k: "sd", t: "Superior derecha", r: "18–11" }, { k: "si", t: "Superior izquierda", r: "21–28" },
  { k: "id", t: "Inferior derecha", r: "48–41" }, { k: "ii", t: "Inferior izquierda", r: "31–38" },
];
const MID = X0 + 8 * CW + GAP / 2;
function viewBoxOf(v: Vista): string {
  if (v === "todo") return `0 0 ${TOTAL_W} ${TOTAL_H}`;
  const x0 = v === "sd" || v === "id" ? X0 - 4 : MID - 4, x1 = v === "sd" || v === "id" ? MID + 4 : TOTAL_W - X0 + 4;
  const up = v === "sd" || v === "si";
  return `${x0} ${up ? 0 : 229} ${x1 - x0} ${up ? 228 : TOTAL_H - 229}`;
}

export default function OdoChart({ items, sel, pend, marked, onTooth, onBox, forPrint, vista = "todo" }: { items: Finding[]; sel?: number | null; pend?: number | null; marked?: number[]; onTooth?: (n: number) => void; onBox?: (n: number, row: number) => void; forPrint?: boolean; vista?: Vista }) {
  const rec = recuadros(items);
  const boxY = (n: number, idx: number): number | null => {
    const g = geo(n);
    if (g.temp) return g.up ? 40 : 392;
    if (idx > 1) return null;
    return g.up ? (idx === 0 ? 20 : 0) : idx === 0 ? 412 : 432;
  };
  const all = [...PERM_UP, ...PERM_LOW, ...TEMP_UP, ...TEMP_LOW];
  return (
    <svg viewBox={viewBoxOf(vista)} role="img" aria-label="Odontograma" style={{ width: "100%", minWidth: forPrint || vista !== "todo" ? undefined : 620, height: "auto", display: "block", background: "#fff", borderRadius: 10, fontFamily: "Arial, sans-serif" }}>
      {/* línea media y separador de temporales */}
      <line x1={X0 + 8 * CW + GAP / 2} y1={64} x2={X0 + 8 * CW + GAP / 2} y2={392} stroke={INK} strokeWidth={2.4} />
      <line x1={X0 + 3 * CW} y1={226} x2={X0 + 13 * CW + GAP} y2={226} stroke={INK} strokeWidth={1} />
      {all.map((n) => {
        const g = geo(n);
        const list = rec.get(n) ?? [];
        const rowsY = [boxY(n, 0), boxY(n, 1)];
        return (
          <g key={n}>
            {/* recuadros (temporales: 1 fila; permanentes: 2) */}
            {(g.temp ? [0] : [0, 1]).map((i) => { const y = rowsY[i]; const it = list[i]; if (y === null || y === undefined) return null; const fs = it ? Math.min(11.5, 38 / (Math.max(it.sigla.length, 1) * 0.66)) : 11.5; return <g key={i}><rect x={g.x + 1} y={y} width={CW - 2} height={BOX} fill="#fff" stroke={INK} strokeWidth={1} />{it && <text x={g.cx} y={y + 14} textAnchor="middle" fontSize={fs} fontWeight={800} fill={COLOR_HEX[it.color]}>{it.sigla}</text>}{onBox && !forPrint && <rect x={g.x + 1} y={y} width={CW - 2} height={BOX} fill="transparent" style={{ cursor: "text" }} tabIndex={0} role="button" aria-label={`Recuadro ${i + 1} de la pieza ${n}`} onClick={() => onBox(n, i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBox(n, i); } }} />}</g>; })}
            <text x={g.cx} y={g.numY} textAnchor="middle" fontSize={g.temp ? 10 : 11} fontWeight={800} fill={INK}>{n}</text>
            <Tooth n={n} items={items} sel={sel === n || pend === n || !!marked?.includes(n)} />
            {onTooth && !forPrint && <rect x={g.x} y={Math.min(g.crownY, g.apexY) - 2} width={CW} height={g.S + g.rootLen + 4} fill="transparent" style={{ cursor: "pointer" }} tabIndex={0} role="button" aria-label={`Diente ${n}`} onClick={() => onTooth(n)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTooth(n); } }} />}
          </g>
        );
      })}
      <Overlays items={items} />
    </svg>
  );
}
