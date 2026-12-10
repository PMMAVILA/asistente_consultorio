"use client";
import { useMemo, useState } from "react";
import { btnOutline, btnPrimary, fieldStyle } from "@/components/ui/kit";
import { useBrand } from "@/lib/brand";
import { MONTHS_LONG, labelShort } from "@/lib/dates";
import { useToday } from "@/lib/hooks";
import { type CabeceraSunat, FORMATO_NOMBRE, type FormatoSunat, cabeceraProducto, registroHtml, registroSunat, replay, valorizado } from "@/lib/kardex";
import { kardexTomar } from "@/lib/kardex-nav";
import { TABLA12 } from "@/lib/sunat-inventario";
import { useMod } from "@/lib/mod";
import { limaDateOf } from "@/lib/reports";
import { toast } from "@/lib/toast";

const money = (n: number) => "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qf = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const PERIODS = ["Este mes", "Este año", "Todo", "Rango"] as const;

function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const cardStyle: React.CSSProperties = { borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 2, minWidth: 150, flex: "1 1 150px" };
const seg = (on: boolean): React.CSSProperties => ({ cursor: "pointer", minHeight: 40, display: "flex", alignItems: "center", padding: "0 14px", borderRadius: 10, fontSize: 13, fontWeight: 700, border: 0, fontFamily: "inherit", background: on ? "var(--grad-btn)" : "var(--surface)", color: on ? "#fff" : "var(--ink-900)", boxShadow: on ? "none" : "inset 0 0 0 1px var(--line)" });

/** Registro de inventario permanente oficial de SUNAT: Formato 13.1 (valorizado) y 12.1 (unidades físicas), por producto, más el inventario valorizado. */
export function Kardex() {
  const { data: d } = useMod();
  const brand = useBrand();
  const today = useToday();
  const [view, setView] = useState<"prod" | "val">("prod");
  const [fmt, setFmt] = useState<FormatoSunat>("13.1");
  const [pid, setPid] = useState(() => kardexTomar());
  const [per, setPer] = useState<(typeof PERIODS)[number]>("Este mes");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [q, setQ] = useState("");
  const moves = useMemo(() => d.kardex ?? [], [d.kardex]);
  const items = useMemo(() => d.inv.slice().sort((a, b) => a.n.localeCompare(b.n, "es", { sensitivity: "base" })), [d.inv]);
  const shown = items.filter((i) => !q.trim() || `${i.n} ${i.code ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const item = d.inv.find((i) => i.id === pid) ?? items[0];
  const range = !today ? { from: null as string | null, to: null as string | null } : per === "Este mes" ? { from: today.slice(0, 8) + "01", to: today } : per === "Este año" ? { from: today.slice(0, 4) + "-01-01", to: today } : per === "Rango" ? { from: custom.from || null, to: custom.to || null } : { from: null, to: null };
  const periodLabel = !today ? "" : per === "Este mes" ? `${MONTHS_LONG[Number(today.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} ${today.slice(0, 4)}` : per === "Este año" ? `Año ${today.slice(0, 4)}` : per === "Todo" ? "Todo el historial" : `${range.from ? labelShort(range.from) : "inicio"} al ${range.to ? labelShort(range.to) : "hoy"}`;
  const val = useMemo(() => valorizado(d.inv, moves), [d.inv, moves]);
  const totalVal = Math.round(val.reduce((n, r) => n + r.total, 0) * 100) / 100;
  const registro = useMemo(() => (item ? registroSunat(item, moves, range.from, range.to, limaDateOf) : null), [item, moves, range.from, range.to]);
  const rowsAll = useMemo(() => (item ? replay(item, moves) : []), [item, moves]);
  const last = rowsAll.at(-1)?.saldo;
  const cab: CabeceraSunat = { clinic: brand.name, ruc: brand.ruc, razonSocial: brand.razonSocial, establecimiento: brand.address, periodo: periodLabel };
  const faltaRuc = !brand.ruc.trim() || !brand.razonSocial.trim();
  const todos = () => d.inv.slice().sort((a, b) => (a.code ?? a.n).localeCompare(b.code ?? b.n, "es", { numeric: true })).map((i) => ({ item: i, registro: registroSunat(i, moves, range.from, range.to, limaDateOf) }));

  function imprimir(all: boolean) {
    if (!registro || !item) return;
    const w = window.open("", "_blank");
    if (!w) return toast("Permite ventanas emergentes para imprimir");
    w.document.write(registroHtml(fmt, cab, all ? todos() : [{ item, registro }]));
    w.document.close();
  }
  async function excel(all: boolean) {
    try {
      if (view === "val") { const { buildValorizadoWorkbook } = await import("@/lib/kardex-xlsx"); download(`inventario-valorizado-${today}.xlsx`, await buildValorizadoWorkbook({ clinic: brand.name, label: `Al ${labelShort(today)}`, rows: val })); }
      else if (registro && item) { const { buildRegistroWorkbook } = await import("@/lib/kardex-xlsx"); download(`formato-${fmt.replace(".", "_")}-${all ? "todos" : (item.code ?? item.n).replace(/[^\w-]+/g, "_")}-${today}.xlsx`, await buildRegistroWorkbook(fmt, cab, all ? todos() : [{ item, registro }])); }
      toast("Excel descargado");
    } catch { toast("No se pudo generar el Excel"); }
  }

  const th: React.CSSProperties = { padding: "8px 10px", fontSize: 11, fontWeight: 800, letterSpacing: ".03em", textTransform: "uppercase", color: "var(--ink-500)", textAlign: "center", borderBottom: "1px solid var(--line)" };
  const td: React.CSSProperties = { padding: "8px 10px", fontSize: 13, textAlign: "right", whiteSpace: "nowrap", borderBottom: "1px solid var(--line)" };
  const v13 = fmt === "13.1";
  const mov = (m?: { q: number; cu: number; total: number }, key = "") => (v13 ? (m ? [<td key={key + "q"} className="tnum" style={td}>{qf(m.q)}</td>, <td key={key + "c"} className="tnum" style={td}>{money(m.cu)}</td>, <td key={key + "t"} className="tnum" style={td}>{money(m.total)}</td>] : [<td key={key + "q"} style={td} />, <td key={key + "c"} style={td} />, <td key={key + "t"} style={td} />]) : [m ? <td key={key + "q"} className="tnum" style={td}>{qf(m.q)}</td> : <td key={key + "q"} style={td} />]);
  const cabItem = item ? cabeceraProducto(item) : null;
  const kv = (k: string, v: string) => <div style={{ display: "flex", gap: 8, fontSize: 13 }}><b style={{ minWidth: 220, color: "var(--ink-700)" }}>{k}</b><span>{v || "—"}</span></div>;
  const span = v13 ? 3 : 1;

  return (
    <div style={{ padding: "20px 20px 40px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1240, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>Kardex</h1>
          <div style={{ fontSize: 13, color: "var(--ink-500)" }}>Registro de inventario permanente según los formatos oficiales de SUNAT · promedio ponderado</div>
        </div>
        <div role="tablist" style={{ display: "flex", gap: 6 }}>
          <button type="button" role="tab" aria-selected={view === "prod"} style={seg(view === "prod")} onClick={() => setView("prod")}>Registro por producto</button>
          <button type="button" role="tab" aria-selected={view === "val"} style={seg(view === "val")} onClick={() => setView("val")}>Inventario valorizado</button>
        </div>
      </div>

      {view === "val" ? (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div style={cardStyle}><span style={{ fontSize: 12, color: "var(--ink-500)" }}>Valor del inventario</span><b className="tnum" style={{ fontSize: 22 }}>{money(totalVal)}</b></div>
            <div style={cardStyle}><span style={{ fontSize: 12, color: "var(--ink-500)" }}>Productos</span><b className="tnum" style={{ fontSize: 22 }}>{val.length}</b></div>
            <button type="button" onClick={() => void excel(false)} style={{ ...btnOutline, alignSelf: "center" }}>Descargar Excel</button>
          </div>
          <div style={{ overflowX: "auto", borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 640 }}>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Código</th><th style={{ ...th, textAlign: "left" }}>Producto</th><th style={{ ...th, textAlign: "left" }}>Unidad</th><th style={th}>Stock</th><th style={th}>Costo promedio</th><th style={th}>Valor</th></tr></thead>
              <tbody>
                {val.map((r) => <tr key={r.id}><td style={{ ...td, textAlign: "left" }}>{r.code}</td><td style={{ ...td, textAlign: "left", fontWeight: 700 }}>{r.n}</td><td style={{ ...td, textAlign: "left" }}>{r.u}</td><td className="tnum" style={td}>{qf(r.qty)}</td><td className="tnum" style={td}>{money(r.cu)}</td><td className="tnum" style={{ ...td, fontWeight: 700 }}>{money(r.total)}</td></tr>)}
                {!val.length && <tr><td colSpan={6} style={{ ...td, textAlign: "center", color: "var(--ink-500)" }}>Aún no hay productos en el inventario.</td></tr>}
                {val.length > 0 && <tr><td style={td} /><td style={{ ...td, textAlign: "left", fontWeight: 800 }}>Total</td><td style={td} /><td style={td} /><td style={td} /><td className="tnum" style={{ ...td, fontWeight: 800 }}>{money(totalVal)}</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Los productos sin costo registrado valen S/ 0. El costo se completa con las compras (Egresos) o al editar el producto en Inventario.</div>
        </>
      ) : (
        <>
          {faltaRuc && <div role="alert" style={{ padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 600, lineHeight: 1.5 }}>Falta el RUC o la razón social de la empresa: son datos de cabecera obligatorios del formato. Complétalos en Configuración → Marca y contacto.</div>}
          <div role="group" aria-label="Formato" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" aria-pressed={fmt === "13.1"} style={seg(fmt === "13.1")} onClick={() => setFmt("13.1")}>Formato 13.1 · Valorizado</button>
            <button type="button" aria-pressed={fmt === "12.1"} style={seg(fmt === "12.1")} onClick={() => setFmt("12.1")}>Formato 12.1 · Unidades físicas</button>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 700, flex: "1 1 260px" }}>Buscar producto
              <input id="kx-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o código" style={{ ...fieldStyle, height: 42 }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 700, flex: "1 1 260px" }}>Producto
              <select id="kx-prod" value={item?.id ?? ""} onChange={(e) => setPid(e.target.value)} style={{ ...fieldStyle, height: 42 }}>
                {shown.map((i) => <option key={i.id} value={i.id}>{i.code ? `${i.code} · ` : ""}{i.n} · {i.qty} {i.u}</option>)}
                {!shown.length && <option value="">Sin resultados</option>}
              </select>
            </label>
          </div>
          <div role="group" aria-label="Periodo" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {PERIODS.map((p) => <button key={p} type="button" aria-pressed={per === p} style={seg(per === p)} onClick={() => setPer(p)}>{p}</button>)}
            {per === "Rango" && <>
              <input aria-label="Desde" type="date" value={custom.from} max={today} onChange={(e) => setCustom({ ...custom, from: e.target.value })} style={{ ...fieldStyle, height: 40, width: 160 }} />
              <input aria-label="Hasta" type="date" value={custom.to} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} style={{ ...fieldStyle, height: 40, width: 160 }} />
            </>}
          </div>
          {item && registro && cabItem ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "12px 14px", borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)" }}>
                <b style={{ fontSize: 13 }}>FORMATO {fmt}: «{FORMATO_NOMBRE[fmt]}»</b>
                {kv("Período", periodLabel)}{kv("RUC", brand.ruc)}{kv("Razón social", brand.razonSocial || brand.name)}{kv("Establecimiento", brand.address)}
                {kv("Código de la existencia", cabItem.codigo)}{kv("Tipo de existencia (Tabla 5)", `${cabItem.tipo} · ${cabItem.tipoNombre}`)}{kv("Descripción", cabItem.descripcion)}{kv("Unidad de medida (Tabla 6)", `${cabItem.unidad} · ${cabItem.unidadNombre}`)}{v13 && kv("Método de valuación", cabItem.metodo)}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={() => imprimir(false)} style={btnPrimary()}>Imprimir / PDF de este producto</button>
                <button type="button" onClick={() => imprimir(true)} style={btnOutline}>Imprimir todos los productos</button>
                <button type="button" onClick={() => void excel(false)} style={btnOutline}>Excel de este producto</button>
                <button type="button" onClick={() => void excel(true)} style={btnOutline}>Excel de todos (una hoja por producto)</button>
              </div>
              <div style={{ overflowX: "auto", borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)" }}>
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: v13 ? 1180 : 820 }}>
                  <thead>
                    <tr><th style={th} colSpan={4}>Documento de traslado, comprobante de pago, documento interno o similar</th><th style={th} rowSpan={2}>Tipo de operación (Tabla 12)</th><th style={th} colSpan={span}>Entradas</th><th style={th} colSpan={span}>Salidas</th><th style={th} colSpan={span}>Saldo final</th></tr>
                    <tr><th style={th}>Fecha</th><th style={th}>Tipo (T. 10)</th><th style={th}>Serie</th><th style={th}>Número</th>{[0, 1, 2].flatMap((g) => (v13 ? ["Cant.", "C. unit.", "C. total"] : ["Cant."]).map((h, i) => <th key={`${g}${i}`} style={th}>{h}</th>))}</tr>
                  </thead>
                  <tbody>
                    {registro.filas.map((f, i) => (
                      <tr key={i}>
                        <td className="tnum" style={{ ...td, textAlign: "left" }}>{f.fecha ? labelShort(f.fecha) : "—"}</td>
                        <td style={{ ...td, textAlign: "center" }}>{f.tipo}</td><td style={{ ...td, textAlign: "center" }}>{f.serie}</td><td style={{ ...td, textAlign: "center" }}>{f.numero}</td>
                        <td style={{ ...td, textAlign: "left", whiteSpace: "normal", minWidth: 200 }}><b>{f.op}</b> · {TABLA12[f.op]}{f.detalle && <div style={{ fontSize: 12, color: "var(--ink-500)" }}>{f.detalle}</div>}</td>
                        {mov(f.entrada, "e")}{mov(f.salida, "s")}{mov(f.saldo, "x")}
                      </tr>
                    ))}
                    {!registro.filas.length && <tr><td colSpan={5 + span * 3} style={{ ...td, textAlign: "center", color: "var(--ink-500)", whiteSpace: "normal" }}>Sin movimientos en este periodo. Las compras (Egresos), los consumos en atención y las entradas o salidas manuales del Inventario aparecen aquí.</td></tr>}
                    {registro.filas.length > 0 && (
                      <tr style={{ background: "var(--muted)", fontWeight: 800 }}>
                        <td style={{ ...td, textAlign: "left" }} colSpan={5}>TOTALES</td>
                        {v13 ? <><td className="tnum" style={td}>{qf(registro.entradas.q)}</td><td style={td} /><td className="tnum" style={td}>{money(registro.entradas.total)}</td><td className="tnum" style={td}>{qf(registro.salidas.q)}</td><td style={td} /><td className="tnum" style={td}>{money(registro.salidas.total)}</td><td style={td} colSpan={3} /></> : <><td className="tnum" style={td}>{qf(registro.entradas.q)}</td><td className="tnum" style={td}>{qf(registro.salidas.q)}</td><td style={td} /></>}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.55 }}>
                Saldo actual: <b>{qf(item.qty)} {item.u}</b>{last ? ` · costo promedio ${money(last.cu)} · valor ${money(last.total)}` : ""}. La primera fila de cada periodo es el saldo inicial (tipo de operación 16), como pide el formato. Las compras llevan el tipo, serie y número del comprobante; los movimientos internos (consumo en atención, ajustes) usan documento interno tipo 00 con un correlativo.
              </div>
            </>
          ) : <div style={{ color: "var(--ink-500)", fontSize: 14 }}>Aún no hay productos en el inventario.</div>}
        </>
      )}
    </div>
  );
}
