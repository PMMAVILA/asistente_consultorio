"use client";
import { useEffect, useState } from "react";
import { isRemote } from "@/lib/backend/config";
import { comprobantesPorCobro } from "@/lib/sunat/list";
import Icon from "@/components/ui/Icon";
import { agendaStore } from "@/lib/agenda-store";
import { MONTHS_LONG, labelShort } from "@/lib/dates";
import { useDoctors } from "@/lib/doctors";
import { useToday } from "@/lib/hooks";
import { patientsStore } from "@/lib/patients";
import { plansStore } from "@/lib/clinical";
import { expensesStore } from "@/lib/expenses";
import { paymentsStore } from "@/lib/payments";
import { PERIOD_NAMES, type Period, type Range, type Report, type Table, buildReports, fmtCell } from "@/lib/reports";
import { useMedia } from "@/lib/media";
import { useMod } from "@/lib/mod";
import { toast } from "@/lib/toast";
import { REPORT_GROUPS, REPORT_META, searchReports } from "@/lib/report-catalog";
import { type Story, type Tone, previousRange, storyOf } from "@/lib/report-stories";
import { CHART_CSS, ChartView } from "./ReportCharts";

function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const chip = (on: boolean): React.CSSProperties => ({ cursor: "pointer", minHeight: 40, padding: "0 16px", borderRadius: 999, border: 0, fontWeight: 700, fontSize: 14, fontFamily: "inherit", background: on ? "var(--grad-btn)" : "var(--surface)", color: on ? "#fff" : "var(--ink-900)", boxShadow: on ? "none" : "inset 0 0 0 1px var(--line)" });
const btn = (primary = false): React.CSSProperties => ({ cursor: "pointer", minHeight: 42, padding: "0 16px", borderRadius: 12, border: 0, display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, fontFamily: "inherit", background: primary ? "var(--grad-btn)" : "var(--surface)", color: primary ? "#fff" : "var(--ink-900)", boxShadow: primary ? "none" : "inset 0 0 0 1px var(--line)" });
const dateInput: React.CSSProperties = { height: 40, borderRadius: 10, border: "1px solid var(--line)", padding: "0 10px", fontSize: 14, background: "var(--surface)", color: "inherit", fontFamily: "inherit" };

/** Tabla de datos con encabezado fijo, números alineados a la derecha y fila de totales. */
function DataTable({ t, empty }: { t: Table; empty: string }) {
  const num = (c: number) => !!t.money?.includes(c) || !!t.pct?.includes(c) || (t.rows.length > 0 && typeof t.rows[0][c] === "number");
  const th: React.CSSProperties = { position: "sticky", top: 0, background: "var(--brand-50)", color: "var(--brand-800)", fontSize: 12, fontWeight: 800, padding: "10px 12px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" };
  return (
    <div style={{ overflow: "auto", maxHeight: 420, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
      <table className="tnum" style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: 14 }}>
        <thead>
          <tr>{t.columns.map((c, i) => <th key={c} scope="col" style={{ ...th, textAlign: num(i) ? "right" : "left" }}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {t.rows.map((r, ri) => (
            <tr key={ri} style={{ background: ri % 2 ? "var(--bone)" : "transparent" }}>
              {r.map((v, c) => <td key={c} style={{ padding: "9px 12px", textAlign: num(c) ? "right" : "left", borderBottom: "1px solid var(--line)", whiteSpace: typeof v === "number" || String(v).length < 24 ? "nowrap" : "normal" }}>{fmtCell(t, c, v)}</td>)}
            </tr>
          ))}
          {t.rows.length === 0 && <tr><td colSpan={t.columns.length} style={{ padding: 20, textAlign: "center", color: "var(--ink-500)" }}>{empty}</td></tr>}
        </tbody>
        {t.total && t.rows.length > 0 && (
          <tfoot>
            <tr>{t.total.map((v, c) => <td key={c} style={{ padding: "10px 12px", fontWeight: 800, textAlign: num(c) ? "right" : "left", background: "var(--brand-50)", whiteSpace: "nowrap" }}>{fmtCell(t, c, v)}</td>)}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

const TONE_UI: Record<Tone, { label: string; bg: string; fg: string; icon: "circle-check" | "triangle-alert" | "info" | "circle-x" }> = {
  good: { label: "Buena señal", bg: "var(--success-bg)", fg: "var(--success-fg)", icon: "circle-check" },
  warn: { label: "Ojo", bg: "var(--warning-bg)", fg: "var(--warning-fg)", icon: "triangle-alert" },
  bad: { label: "Importante", bg: "var(--error-bg)", fg: "var(--error-fg)", icon: "circle-x" },
  info: { label: "Tip", bg: "var(--info-bg)", fg: "var(--info-fg)", icon: "info" },
};

/** La historia del reporte: titular, cifras clave, qué dicen los números, gráficos y qué hacer. */
function StoryView({ story }: { story: Story }) {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25, letterSpacing: "-.01em", margin: 0 }}>{story.headline}</p>
        {story.kpis.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 }}>
            {story.kpis.map((k) => (
              <div key={k.label} style={{ background: "var(--bone)", borderRadius: 12, padding: "10px 14px" }}>
                <div style={{ fontSize: 12, color: "var(--ink-500)", fontWeight: 600 }}>{k.label}</div>
                <div className="tnum" style={{ fontSize: 22, fontWeight: 800 }}>{k.value}</div>
                {k.delta && <div style={{ fontSize: 12, fontWeight: 700, color: k.delta.good === null ? "var(--ink-500)" : k.delta.good ? "var(--success-fg)" : "var(--error-fg)" }}>{k.delta.text}</div>}
              </div>
            ))}
          </div>
        )}
        {story.points.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 4, fontSize: 14, lineHeight: 1.5 }}>
            {story.points.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
      </div>
      {story.charts.length > 0 && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 14 }}>{story.charts.map((c) => <ChartView key={c.title} c={c} />)}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>Qué te recomendamos</h3>
        {story.tips.map((t) => {
          const u = TONE_UI[t.tone];
          return (
            <div key={t.text} style={{ display: "flex", gap: 10, alignItems: "flex-start", background: u.bg, color: u.fg, borderRadius: 12, padding: "10px 14px", fontSize: 14, lineHeight: 1.5 }}>
              <span style={{ marginTop: 2, display: "flex" }}><Icon name={u.icon} size={18} /></span>
              <span><b>{u.label}: </b>{t.text}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function Reportes() {
  const today = useToday();
  const [{ appts }] = agendaStore.useStore();
  const [payments] = paymentsStore.useStore();
  const [patients] = patientsStore.useStore();
  const [plans] = plansStore.useStore();
  const [expenses] = expensesStore.useStore();
  const doctors = useDoctors();
  const media = useMedia();
  const { data: mod } = useMod();
  const [period, setPeriod] = useState<Period>(1);
  const [custom, setCustom] = useState<Range>({ from: "", to: "" });
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState("ing");
  const [q, setQ] = useState("");
  const [sunat, setSunat] = useState<Record<string, string>>({});
  useEffect(() => { if (isRemote) void comprobantesPorCobro().then(setSunat).catch(() => {}); }, []);

  if (!today) return null;
  const range0 = period === 3 && !custom.from && !custom.to ? { from: today.slice(0, 8) + "01", to: today } : custom;
  const { reports, summary, range } = buildReports({ today, period, custom: period === 3 ? range0 : undefined, appts, payments, patients, doctors, services: media.services, mats: mod.mats, inv: mod.inv, plans, expenses, sunat });
  const periodLabel = period === 1 ? `${MONTHS_LONG[Number(today.slice(5, 7)) - 1]} ${today.slice(0, 4)}` : period === 2 ? `año ${today.slice(0, 4)}` : `${labelShort(range.from)} al ${labelShort(range.to)}`;
  const money = (n: number) => "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shown = reports.find((r) => r.id === sel) ?? reports[0];
  // Periodo anterior, para decir si subió o bajó.
  const prevR = previousRange(today, period, range);
  const prev = buildReports({ today, period: 3, custom: prevR.range, appts, payments, patients, doctors, services: media.services, mats: mod.mats, inv: mod.inv, plans, expenses }).summary;
  const story = storyOf(shown, { periodLabel, summary, prev, prevLabel: prevR.label });
  const found = searchReports(reports, q);
  const stamp = `${["semana", "mes", "anio", "rango"][period]}-${range.from}_${range.to}`;

  async function excelAll() {
    setBusy(true);
    try {
      const { buildWorkbook } = await import("@/lib/reports-xlsx");
      download(`reportes-${stamp}.xlsx`, await buildWorkbook({ reports, summary, periodLabel, appts, doctors, range }));
      toast("Excel descargado");
    } catch {
      toast("No se pudo generar el Excel");
    }
    setBusy(false);
  }
  async function excelOne(r: Report) {
    try {
      const { buildReportWorkbook } = await import("@/lib/reports-xlsx");
      download(`${r.id}-${stamp}.xlsx`, await buildReportWorkbook(r, periodLabel));
      toast("Excel descargado");
    } catch {
      toast("No se pudo generar el Excel");
    }
  }

  return (
    <div style={{ padding: "24px 28px 48px", display: "flex", flexDirection: "column", gap: 18, maxWidth: 1200 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em", margin: 0 }}>Reportes</h1>
          <div style={{ color: "var(--ink-500)", fontSize: 14 }}>{periodLabel} · calculado con las citas, cobros y pacientes registrados</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => window.print()} style={btn()}><Icon name="printer" size={18} />Imprimir</button>
          <button type="button" onClick={excelAll} disabled={busy} style={{ ...btn(true), opacity: busy ? 0.7 : 1 }}><Icon name="download" size={18} />{busy ? "Generando…" : "Descargar Excel"}</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }} role="group" aria-label="Periodo">
        {PERIOD_NAMES.map((n, i) => <button key={n} type="button" aria-pressed={period === i} onClick={() => setPeriod(i as Period)} style={chip(period === i)}>{n}</button>)}
        {period === 3 && (
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Desde <input type="date" value={range.from} max={today} onChange={(e) => setCustom({ ...range, from: e.target.value })} style={dateInput} /></label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Hasta <input type="date" value={range.to} max={today} onChange={(e) => setCustom({ ...range, to: e.target.value })} style={dateInput} /></label>
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        {[["Citas atendidas", String(summary.attended)], ["Citas agendadas", String(summary.total)], ["No-show", summary.noShowPct === null ? "—" : `${summary.noShowPct}%`], ["Ingresos", money(summary.income)]].map(([l, v]) => (
          <div key={l} style={{ background: "var(--surface)", borderRadius: 16, padding: "14px 18px", boxShadow: "var(--shadow-md)" }}>
            <div style={{ fontSize: 13, color: "var(--ink-500)", fontWeight: 600 }}>{l}</div>
            <div className="tnum" style={{ fontSize: 26, fontWeight: 800 }}>{v}</div>
          </div>
        ))}
      </div>

      <style>{CHART_CSS + ".rpt-layout{display:grid;grid-template-columns:300px minmax(0,1fr);gap:18px;align-items:start}.rpt-list{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}@media(max-width:900px){.rpt-layout{grid-template-columns:1fr}.rpt-list{position:static;max-height:300px}}@media print{.rpt-list{display:none}.rpt-layout{display:block}}"}</style>
      <div className="rpt-layout">
        <nav aria-label="Lista de reportes" className="rpt-list" style={{ background: "var(--surface)", borderRadius: 16, boxShadow: "var(--shadow-md)", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ position: "relative", display: "block" }}>
            <span style={{ position: "absolute", left: 12, top: 0, bottom: 0, display: "flex", alignItems: "center", color: "var(--ink-500)" }}><Icon name="search" size={16} /></span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un reporte…" aria-label="Buscar un reporte" style={{ ...dateInput, width: "100%", boxSizing: "border-box", height: 42, paddingLeft: 36, fontSize: 14 }} />
          </label>
          {found.length === 0 && <div style={{ padding: "8px 6px", fontSize: 13, color: "var(--ink-500)" }}>Ningún reporte coincide con «{q}». Prueba con «ingresos», «deudas» o «pacientes».</div>}
          {REPORT_GROUPS.map((g) => {
            const list = g.ids.map((id) => found.find((r) => r.id === id)).filter((r): r is Report => Boolean(r));
            if (!list.length) return null;
            return (
              <div key={g.name} role="group" aria-label={g.name} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--ink-500)", padding: "6px 8px 2px" }}>{g.name}</div>
                {list.map((r) => {
                  const on = shown.id === r.id, meta = REPORT_META[r.id];
                  return (
                    <button key={r.id} type="button" aria-current={on ? "true" : undefined} onClick={() => setSel(r.id)} style={{ cursor: "pointer", textAlign: "left", border: 0, borderRadius: 12, padding: "9px 10px", display: "flex", gap: 10, alignItems: "center", fontFamily: "inherit", background: on ? "var(--brand-50)" : "transparent", color: "inherit", boxShadow: on ? "inset 0 0 0 1.5px var(--brand-200)" : "none" }}>
                      <span style={{ color: on ? "var(--brand-800)" : "var(--ink-500)", display: "flex" }}>{meta && <Icon name={meta.icon} size={18} />}</span>
                      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <b style={{ fontSize: 14, color: on ? "var(--brand-800)" : "var(--ink-900)" }}>{r.title}</b>
                        {meta && <span style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.35 }}>{meta.question}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <section key={shown.id} aria-label={shown.title} className="rpt-viz" style={{ background: "var(--surface)", borderRadius: 16, padding: 20, boxShadow: "var(--shadow-md)", display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{shown.title}</h2>
              <div style={{ fontSize: 13, color: "var(--ink-500)" }}>{REPORT_META[shown.id]?.question} · {periodLabel}</div>
            </div>
            <button type="button" onClick={() => excelOne(shown)} style={btn()}><Icon name="download" size={16} />Excel</button>
          </div>
          <StoryView story={story} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>Los números</h3>
            <div style={{ fontSize: 13, color: "var(--ink-500)" }}>{shown.sub}</div>
            <DataTable t={shown.summary} empty="Sin datos en este periodo" />
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14, color: "var(--brand-text)", minHeight: 32 }}>Ver detalle · {shown.detail.title} ({shown.detail.table.rows.length})</summary>
              <div style={{ marginTop: 10 }}><DataTable t={shown.detail.table} empty="Sin registros en este periodo" /></div>
            </details>
          </div>
        </section>
      </div>
    </div>
  );
}
