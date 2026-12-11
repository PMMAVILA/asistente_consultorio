"use client";
import { isISODate, labelShort } from "@/lib/dates";
import { type Chart, soles } from "@/lib/report-stories";

/**
 * Gráficos de los reportes (HTML/SVG, sin librerías). Barras de 20 px como máximo con el extremo redondeado, líneas de referencia punteadas,
 * un rótulo solo donde importa, y huecos de 2 px entre piezas. Colores: ranking en el verde de la marca; series y partes con la paleta categórica
 * validada (azul, naranja, aguamarina, amarillo, magenta, verde); estado con la paleta de estado (siempre acompañada de su nombre).
 */
export const CHART_CSS = `
.rpt-viz{--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--good:#0aac23;--warning:#fbb315;--serious:#f18a59;--critical:#dc3c3d;--bar:var(--brand-600);--grid:var(--line)}
html[data-theme="dark"] .rpt-viz{--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23}
.rpt-row:focus-visible,.rpt-col:focus-visible{outline:2px solid var(--brand-500);outline-offset:2px;border-radius:6px}
`;

const SLOTS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];
// Texto dentro de una pieza de color: blanco u oscuro según el fondo (los mismos dos en claro y oscuro).
const ON = ["#fff", "#191919", "#191919", "#191919", "#191919", "#fff"];
const TONE: Record<string, { c: string; on: string }> = { good: { c: "var(--good)", on: "#191919" }, warning: { c: "var(--warning)", on: "#191919" }, serious: { c: "var(--serious)", on: "#191919" }, critical: { c: "var(--critical)", on: "#fff" } };
const TONE_NAME: Record<string, string> = { good: "al día", warning: "atención", serious: "riesgo", critical: "urgente" };

const fmt = (n: number, unit: "money" | "count") => (unit === "money" ? soles(n) : n.toLocaleString("en-US", { maximumFractionDigits: 1 }));
const nice = (max: number) => { if (max <= 0) return 1; const p = 10 ** Math.floor(Math.log10(max)), f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const tick = (n: number, unit: "money" | "count") => (n >= 1000 ? `${unit === "money" ? "S/ " : ""}${n / 1000}K`.replace(".0K", "K") : unit === "money" ? `S/ ${n}` : String(n));
const xLabel = (l: string) => (isISODate(l) ? labelShort(l) : l);

function Card({ title, children, legend }: { title: string; children: React.ReactNode; legend?: React.ReactNode }) {
  return (
    <figure style={{ margin: 0, background: "var(--bone)", borderRadius: 14, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <figcaption style={{ fontSize: 14, fontWeight: 800 }}>{title}</figcaption>
      {children}
      {legend}
    </figure>
  );
}

function Bars({ c }: { c: Extract<Chart, { kind: "bars" }> }) {
  const max = Math.max(1, ...c.rows.map((r) => r.value));
  return (
    <Card title={c.title}>
      <div role="list" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {c.rows.map((r) => (
          <div key={r.label} role="listitem" tabIndex={0} className="rpt-row" title={`${r.label}: ${fmt(r.value, c.unit)}`} style={{ display: "grid", gridTemplateColumns: "minmax(80px, 34%) 1fr", gap: 10, alignItems: "center", fontSize: 13 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <span style={{ height: 18, width: `${Math.max(1, (r.value / max) * 100)}%`, maxWidth: "calc(100% - 70px)", borderRadius: "0 4px 4px 0", background: r.label.startsWith("Otros") ? "var(--ink-500)" : "var(--bar)", opacity: r.label.startsWith("Otros") ? 0.45 : 1 }} />
              <b className="tnum" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{fmt(r.value, c.unit)}</b>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

const W = 640, H = 210, PL = 46, PR = 8, PT = 14, PB = 30;

function Axis({ max, unit }: { max: number; unit: "money" | "count" }) {
  const steps = [0, max / 2, max];
  return (
    <>
      {steps.map((v) => {
        const y = PT + (H - PT - PB) * (1 - v / max);
        return (
          <g key={v}>
            <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="var(--grid)" strokeWidth={1} />
            <text x={PL - 6} y={y + 4} textAnchor="end" fontSize={11} fill="var(--ink-500)">{tick(v, unit)}</text>
          </g>
        );
      })}
    </>
  );
}

function Columns({ c }: { c: Extract<Chart, { kind: "columns" }> }) {
  const max = nice(Math.max(1, ...c.rows.map((r) => r.value))), n = c.rows.length, slot = (W - PL - PR) / Math.max(1, n), bw = Math.min(20, slot * 0.7);
  const top = c.rows.reduce((b, r, i) => (r.value > c.rows[b].value ? i : b), 0), every = Math.ceil(n / 8);
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max);
  return (
    <Card title={c.title}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${c.title}: ${n} valores, el mayor ${fmt(c.rows[top].value, c.unit)} en ${xLabel(c.rows[top].label)}`} style={{ width: "100%", height: "auto" }}>
        <Axis max={max} unit={c.unit} />
        {c.rows.map((r, i) => {
          const x = PL + slot * i + (slot - bw) / 2, h = Math.max(r.value > 0 ? 2 : 0, (H - PT - PB) * (r.value / max));
          return (
            <g key={i} tabIndex={0} className="rpt-col">
              <title>{`${xLabel(r.label)}: ${fmt(r.value, c.unit)}`}</title>
              <rect x={x - 2} y={PT} width={bw + 4} height={H - PT - PB} fill="transparent" />
              <path d={`M${x} ${H - PB} V${y(0) - h + 4} Q${x} ${y(0) - h} ${x + 4} ${y(0) - h} H${x + bw - 4} Q${x + bw} ${y(0) - h} ${x + bw} ${y(0) - h + 4} V${H - PB} Z`} fill="var(--bar)" />
              {i % every === 0 && <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize={11} fill="var(--ink-500)">{xLabel(r.label)}</text>}
            </g>
          );
        })}
        {c.avg !== undefined && c.avg > 0 && c.avg <= max && (
          <g>
            <line x1={PL} x2={W - PR} y1={y(c.avg)} y2={y(c.avg)} stroke="var(--ink-500)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={W - PR} y={y(c.avg) - 5} textAnchor="end" fontSize={11} fill="var(--ink-500)">Promedio {fmt(Math.round(c.avg * 10) / 10, c.unit)}</text>
          </g>
        )}
        <text x={PL + slot * top + slot / 2} y={y(c.rows[top].value) - 5} textAnchor="middle" fontSize={11} fontWeight={800} fill="var(--ink-900)">{fmt(c.rows[top].value, c.unit)}</text>
      </svg>
    </Card>
  );
}

function Segments({ c }: { c: Extract<Chart, { kind: "segments" }> }) {
  const total = c.parts.reduce((t, p) => t + p.value, 0) || 1;
  const paint = (p: (typeof c.parts)[number], i: number) => (p.tone ? TONE[p.tone] : { c: SLOTS[i % SLOTS.length], on: ON[i % ON.length] });
  return (
    <Card title={c.title} legend={
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6, fontSize: 13 }}>
        {c.parts.map((p, i) => (
          <li key={p.label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: paint(p, i).c, flex: "none" }} />
            <span style={{ flex: 1 }}>{p.label}{p.tone ? ` · ${TONE_NAME[p.tone]}` : ""}</span>
            <b className="tnum">{fmt(p.value, c.unit)}</b>
          </li>
        ))}
      </ul>
    }>
      <div role="img" aria-label={`${c.title}: ${c.parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}`} style={{ display: "flex", gap: 2, height: 28 }}>
        {c.parts.map((p, i) => {
          const pc = (p.value / total) * 100, k = paint(p, i);
          return <div key={p.label} title={`${p.label}: ${fmt(p.value, c.unit)} (${Math.round(pc)}%)`} style={{ width: `${pc}%`, minWidth: 2, background: k.c, color: k.on, borderRadius: 4, display: "flex", alignItems: "center", paddingLeft: 8, fontSize: 12, fontWeight: 800, whiteSpace: "nowrap" }}>{pc >= 14 ? `${Math.round(pc)}%` : ""}</div>;
        })}
      </div>
    </Card>
  );
}

function Meters({ c }: { c: Extract<Chart, { kind: "meters" }> }) {
  return (
    <Card title={c.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {c.rows.map((r) => {
          const full = r.pct >= 85;
          return (
            <div key={r.label} tabIndex={0} className="rpt-row" title={`${r.label}: ${r.pct}%`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                <span>{r.label}{r.note ? <span style={{ color: "var(--ink-500)" }}> · {r.note}</span> : null}</span>
                <b className="tnum">{r.pct}%{full ? " · casi lleno" : ""}</b>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: "var(--brand-100)", overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, r.pct)}%`, height: "100%", borderRadius: 999, background: full ? "var(--warning)" : "var(--bar)" }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Pair({ c }: { c: Extract<Chart, { kind: "pair" }> }) {
  const n = c.labels.length, all = [...c.a.values, ...c.b.values], max = nice(Math.max(1, ...all)), slot = (W - PL - PR) / Math.max(1, n), bw = Math.min(16, (slot * 0.8) / 2), every = Math.ceil(n / 8);
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max);
  const bar = (x: number, v: number, fill: string) => { const h = Math.max(v > 0 ? 2 : 0, (H - PT - PB) * (v / max)), t = H - PB - h; return h > 0 ? <path d={`M${x} ${H - PB} V${t + 4} Q${x} ${t} ${x + 4} ${t} H${x + bw - 4} Q${x + bw} ${t} ${x + bw} ${t + 4} V${H - PB} Z`} fill={fill} /> : null; };
  const maxA = c.a.values.indexOf(Math.max(...c.a.values));
  return (
    <Card title={c.title} legend={
      <div style={{ display: "flex", gap: 16, fontSize: 13 }}>
        {[[c.a.name, "var(--s1)"], [c.b.name, "var(--s2)"]].map(([name, col]) => <span key={name} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: col }} />{name}</span>)}
      </div>
    }>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${c.title}: ${c.a.name} contra ${c.b.name} en ${n} periodos`} style={{ width: "100%", height: "auto" }}>
        <Axis max={max} unit={c.unit} />
        {c.labels.map((l, i) => {
          const x0 = PL + slot * i + (slot - (bw * 2 + 2)) / 2;
          return (
            <g key={i} tabIndex={0} className="rpt-col">
              <title>{`${xLabel(l)} · ${c.a.name}: ${soles(c.a.values[i])} · ${c.b.name}: ${soles(c.b.values[i])}`}</title>
              <rect x={x0 - 2} y={PT} width={bw * 2 + 6} height={H - PT - PB} fill="transparent" />
              {bar(x0, c.a.values[i], "var(--s1)")}
              {bar(x0 + bw + 2, c.b.values[i], "var(--s2)")}
              {i % every === 0 && <text x={x0 + bw} y={H - 10} textAnchor="middle" fontSize={11} fill="var(--ink-500)">{xLabel(l)}</text>}
            </g>
          );
        })}
        {c.a.values[maxA] > 0 && <text x={PL + slot * maxA + slot / 2} y={y(c.a.values[maxA]) - 5} textAnchor="middle" fontSize={11} fontWeight={800} fill="var(--ink-900)">{soles(c.a.values[maxA])}</text>}
      </svg>
    </Card>
  );
}

export function ChartView({ c }: { c: Chart }) {
  return c.kind === "bars" ? <Bars c={c} /> : c.kind === "columns" ? <Columns c={c} /> : c.kind === "segments" ? <Segments c={c} /> : c.kind === "meters" ? <Meters c={c} /> : <Pair c={c} />;
}
