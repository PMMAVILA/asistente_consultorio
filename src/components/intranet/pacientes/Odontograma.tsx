"use client";
import { hasRole } from "@/lib/roles";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Modal, btnOutline, btnPrimary, fieldStyle } from "@/components/ui/kit";
import { useMediaQuery } from "@/lib/media-query";
import { addNote, anamnesisStore, filesStore, odontogramStore } from "@/lib/clinical";
import { newId } from "@/lib/ids";
import { odontogramPng } from "@/lib/odontogram-image";
import { saveFileBlob, sizeLabel } from "@/lib/patient-files";
import { labelShort, todayISO } from "@/lib/dates";
import { docLine, guardianLine } from "@/lib/age";
import { useMod } from "@/lib/mod";
import {
  CATALOGO, COLOR_HEX, DEF, editarCuadro, recuadros, restablecerCuadro, type Chart, type Estado, type Finding, type Kind, type OdoV2, colorOf, desdeAnterior, emptyV2, copiar, fijar, isUpperTooth, nuevoId, observar, poner, puenteValido, quitar, reabrir, reiniciar, textoHallazgo, validTooth,
} from "@/lib/odontogram-norma";
import type { Patient } from "@/lib/patients";
import { currentUser, sessionStore } from "@/lib/session";
import { toast } from "@/lib/toast";
import OdoChart, { VISTAS, type Vista } from "./OdoChart";
import OdoEditor from "./OdoEditor";

const seg = (on: boolean): React.CSSProperties => ({ cursor: "pointer", minHeight: 42, display: "flex", alignItems: "center", padding: "0 14px", borderRadius: 10, fontSize: 13, fontWeight: 700, border: 0, fontFamily: "inherit", background: on ? "var(--grad-btn)" : "var(--surface)", color: on ? "#fff" : "var(--ink-900)", boxShadow: on ? "none" : "inset 0 0 0 1px var(--line)" });
const GRUPOS = ["Patología", "Tratamiento", "Anomalía", "Entre piezas / arco"] as const;
const swatch = (k: Kind) => { const d = DEF(k); return d.color === "fijo-rojo" ? "#D92D20" : d.color === "fijo-azul" ? "#1D4ED8" : "linear-gradient(90deg,#1D4ED8 50%,#D92D20 50%)"; };

export function Odontograma({ p, onSaved }: { p: Patient; onSaved: () => void }) {
  const [all] = odontogramStore.useStore();
  const [session] = sessionStore.useStore();
  const { data: mod } = useMod();
  const me = currentUser(session, mod);
  const rec = all[p.id];
  const v2: OdoV2 = rec?.v2 ?? emptyV2();
  const [which, setWhich] = useState<"initial" | "evolution">("initial");
  const [kind, setKind] = useState<Kind>("caries");
  const [estado, setEstado] = useState<Estado>("bueno");
  const [sigla, setSigla] = useState<string>("");
  const [dir, setDir] = useState<1 | -1>(1);
  const [sel, setSel] = useState<number | null>(null);
  const [pend, setPend] = useState<number | null>(null);
  const [confirmLock, setConfirmLock] = useState(false);
  const [obsText, setObsText] = useState("");
  const [obsTooth, setObsTooth] = useState("");
  const [grupo, setGrupo] = useState<(typeof GRUPOS)[number]>("Patología");
  const wide = useMediaQuery("(min-width: 900px)");
  const [vista, setVista] = useState<Vista>("sd");
  const [herr, setHerr] = useState(false);
  const [puente, setPuente] = useState<number[]>([]);
  const [cuadro, setCuadro] = useState<{ n: number; row: number; id?: string; text: string; color: "rojo" | "azul"; auto: boolean } | null>(null);
  const [material, setMaterial] = useState("");
  const chart: Chart = v2[which];
  const def = DEF(kind);
  const locked = !!chart.locked;
  const siglaAct = def.siglas ? (def.siglas.includes(sigla) ? sigla : def.siglas[0]) : def.sigla;
  const hasLegacy = !rec?.v2 && !!rec && Object.keys(rec.t ?? {}).length > 0;
  const by = me?.nom;
  const isAdmin = hasRole(me, "Administrador");
  const [adminAct, setAdminAct] = useState<null | "reabrir" | "eliminar">(null);
  const [print, setPrint] = useState<string | null>(null);
  const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");
  const saveV2 = (fn: (v: OdoV2) => OdoV2) => odontogramStore.update((a) => ({ ...a, [p.id]: { ...a[p.id], t: a[p.id]?.t ?? {}, v2: fn(a[p.id]?.v2 ?? emptyV2()), at: Date.now() } }));
  /** Copia histórica: queda en el odontograma y como imagen en el archivo personal del paciente. */
  async function archivar(cual: "initial" | "evolution", ch: Chart, motivo: string, expedicion?: string) {
    saveV2((v) => copiar(v, cual, motivo, by, expedicion));
    try {
      const nombre = cual === "initial" ? "inicial" : "evolución";
      const blob = await odontogramPng({
        svg: renderToStaticMarkup(<OdoChart items={ch.items} forPrint />), title: `ODONTOGRAMA ${cual === "initial" ? "INICIAL" : "· EVOLUCIÓN DEL TRATAMIENTO"}`,
        subtitle: `${p.name}${p.dni ? " · " + docLine(p) : ""} · ${motivo} · ${fechaCorta(todayISO())}`, lines: ch.items.map(textoHallazgo), spec: ch.spec,
        obs: (ch.obs ?? []).map((x) => `${x.tooth ? "Pieza " + x.tooth + ": " : ""}${x.text}`), ...(expedicion ? { expedicion: fechaCorta(expedicion) } : {}),
      });
      const file = new File([blob], `Odontograma ${nombre} - ${motivo} - ${todayISO()}.png`, { type: "image/png" });
      const id = newId();
      const r = await saveFileBlob(p.id, id, file);
      if (!r.ok) return toast(`No se pudo guardar la copia en el archivo del paciente: ${r.error}`);
      filesStore.update((all) => ({ ...all, [p.id]: [...(all[p.id] ?? []), { id, n: file.name, s: sizeLabel(file.size), date: todayISO(), ...(r.path ? { path: r.path } : {}) }] }));
      toast("Copia guardada en el archivo del paciente");
    } catch { toast("No se pudo guardar la copia como imagen; sí quedó en el histórico del odontograma"); }
  }

  const save = (c: Chart) => odontogramStore.update((a) => ({ ...a, [p.id]: { ...a[p.id], t: a[p.id]?.t ?? {}, v2: { ...(a[p.id]?.v2 ?? emptyV2()), [which]: c }, at: Date.now() } }));
  const add = (extra: Partial<Finding> & { teeth: number[] }) => {
    const f: Finding = { id: nuevoId(), kind, at: new Date().toISOString(), ...(by ? { by } : {}), ...(def.color === "estado" ? { estado } : {}), ...(siglaAct ? { sigla: siglaAct } : {}), ...extra };
    save(poner(chart, f));
  };

  function onTooth(n: number) {
    if (locked) return toast("El odontograma inicial ya está fijado: registra los cambios en la evolución del tratamiento.");
    if (!validTooth(n)) return;
    const m = def.modo;
    if (m === "forma" || m === "linea") { setSel(n); return; }
    setSel(null);
    if (m === "texto") return abrirCuadro(n, (recuadros(chart.items).get(n) ?? []).length);
    if (m === "puente") {
      if (puente.length && isUpperTooth(puente[0]) !== isUpperTooth(n)) return toast("Las piezas del puente deben ser del mismo maxilar");
      setPuente((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]));
      return;
    }
    if (m === "diente") return add({ teeth: [n] });
    if (m === "flecha") return add({ teeth: [n], ...(kind === "migracion" || kind === "giroversion" ? { dir } : {}) });
    if (m === "arco") return add({ teeth: [n] });
    // par / tramo: dos toques
    if (pend === null) { setPend(n); toast(`Pieza ${n} elegida: toca la otra pieza`); return; }
    if (pend === n) { setPend(null); return; }
    if (isUpperTooth(pend) !== isUpperTooth(n)) { setPend(null); return toast("Las dos piezas deben ser del mismo maxilar"); }
    add({ teeth: [pend, n] });
    setPend(null);
  }

  /** Abre el editor de texto de un recuadro: escribe lo que necesites y elige azul o rojo. */
  function abrirCuadro(n: number, row: number) {
    if (locked) return toast("El odontograma inicial ya está fijado: registra los cambios en la evolución del tratamiento.");
    const e = (recuadros(chart.items).get(n) ?? [])[row];
    const f = e ? chart.items.find((x) => x.id === e.id) : undefined;
    setCuadro({ n, row, ...(e ? { id: e.id } : {}), text: e?.sigla ?? "", color: e?.color ?? "azul", auto: !!f && (f.texto !== undefined || f.colorTxt !== undefined) });
  }
  function guardarCuadro() {
    if (!cuadro) return;
    const { n, id, text, color } = cuadro;
    if (id) save(editarCuadro(chart, id, text, color, by));
    else if (text.trim()) add({ kind: "texto", teeth: [n], sigla: text.trim().slice(0, 12), estado: color === "rojo" ? "malo" : "bueno" });
    setCuadro(null);
  }
  const resumen = chart.items.map(textoHallazgo);
  function guardarHistoria() {
    if (!resumen.length) return toast("Marca al menos un hallazgo");
    addNote(p.id, `Odontograma ${which === "initial" ? "inicial" : "(evolución)"} · ${resumen.join(" · ")}${chart.spec.trim() ? ` · Especificaciones: ${chart.spec.trim()}` : ""}${(chart.obs ?? []).length ? ` · Observaciones: ${(chart.obs ?? []).map((x) => (x.tooth ? `pieza ${x.tooth}: ` : "") + x.text).join("; ")}` : ""}`, todayISO(), { ...(session?.userId ? { author: session.userId } : {}) });
    onSaved();
    toast("Resumen guardado en la historia clínica");
  }
  function abrirImpresion(ch: Chart, cual: "initial" | "evolution", expedicion: string) {
    const svg = renderToStaticMarkup(<OdoChart items={ch.items} forPrint />);
    const w = window.open("", "_blank");
    if (!w) return toast("Permite ventanas emergentes para imprimir");
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const lines = ch.items.map(textoHallazgo);
    const apo = guardianLine(anamnesisStore.get()[p.id]?.v, todayISO());
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Odontograma · ${esc(p.name)}</title><style>body{font-family:Arial,sans-serif;margin:20px;color:#111}h1{font-size:18px;margin:0}.s{color:#555;font-size:13px;margin:2px 0 12px}svg{width:100%;height:auto}li{font-size:13px;margin:2px 0}.f{display:flex;gap:40px;margin-top:36px;font-size:12px}.f div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}</style></head><body><h1>ODONTOGRAMA ${cual === "initial" ? "INICIAL" : "· EVOLUCIÓN DEL TRATAMIENTO"}</h1><div class="s">${esc(p.name)}${p.dni ? " · " + esc(docLine(p)) : ""}${apo ? "<br>" + esc(apo) : ""}${ch.locked ? " · fijado el " + esc(labelShort(ch.locked.at.slice(0, 10))) : ""}</div>${svg}<p style="font-size:13px"><b>ESPECIFICACIONES:</b> ${esc(ch.spec) || "—"}</p><ul>${lines.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>${(ch.obs ?? []).length ? `<p style="font-size:13px"><b>OBSERVACIONES:</b></p><ul>${(ch.obs ?? []).map((x) => `<li>${x.tooth ? "Pieza " + x.tooth + ": " : ""}${esc(x.text)} <small>(${esc(labelShort(x.at.slice(0, 10)))}${x.by ? " · " + esc(x.by) : ""})</small></li>`).join("")}</ul>` : ""}<div class="f"><div>Odontólogo responsable (firma y sello)</div><div>Fecha de expedición: <b>${esc(fechaCorta(expedicion))}</b></div></div><script>onload=()=>setTimeout(()=>print(),300)</script></body></html>`);
    w.document.close();
  }
  function imprimir(expedicion: string) {
    abrirImpresion(chart, which, expedicion);
    void archivar(which, chart, "Impresión", expedicion);
  }

  const catalog = (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div role="tablist" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {GRUPOS.map((g) => <button key={g} type="button" role="tab" aria-selected={grupo === g} onClick={() => setGrupo(g)} style={seg(grupo === g)}>{g}</button>)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {CATALOGO.filter((d) => d.grupo === grupo).map((d) => (
          <button key={d.kind} type="button" aria-pressed={kind === d.kind} onClick={() => { setKind(d.kind); setSel(null); setPend(null); setSigla(""); setHerr(false); setPuente([]); }}
            style={{ cursor: "pointer", minHeight: 40, display: "flex", alignItems: "center", gap: 8, padding: "0 12px", borderRadius: 10, fontSize: 13, fontWeight: 700, border: 0, fontFamily: "inherit", color: "var(--ink-900)", background: kind === d.kind ? "var(--brand-50)" : "var(--surface)", boxShadow: kind === d.kind ? "inset 0 0 0 2px var(--brand-500)" : "inset 0 0 0 1px var(--line)" }}>
            <span style={{ width: 14, height: 14, borderRadius: 4, background: swatch(d.kind) }} />{d.label}
          </button>
        ))}
      </div>
    </div>
  );
  const options = (
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "var(--brand-50)" }}>
        <span style={{ flex: 1, minWidth: wide ? 220 : 0, fontSize: 13, lineHeight: 1.5 }}><b>{def.label}.</b> {def.ayuda}</span>
        {def.color === "estado" && (
          <div role="group" aria-label="Estado" style={{ display: "flex", gap: 6 }}>
            <button type="button" aria-pressed={estado === "bueno"} onClick={() => setEstado("bueno")} style={{ ...seg(estado === "bueno"), background: estado === "bueno" ? COLOR_HEX.azul : "var(--surface)" }}>{kind === "texto" ? "Azul" : "Buen estado (azul)"}</button>
            <button type="button" aria-pressed={estado === "malo"} onClick={() => setEstado("malo")} style={{ ...seg(estado === "malo"), background: estado === "malo" ? COLOR_HEX.rojo : "var(--surface)" }}>{kind === "texto" ? "Rojo" : "Mal estado (rojo)"}</button>
          </div>
        )}
        {def.siglas && (
          <div role="group" aria-label="Siglas" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {def.siglas.map((s) => <button key={s} type="button" aria-pressed={siglaAct === s} onClick={() => setSigla(s)} style={seg(siglaAct === s)}>{s}</button>)}
          </div>
        )}
        {kind === "puente" && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", flex: "1 1 100%" }}>
            <input id="odo-material" aria-label="Material del puente" value={material} maxLength={8} onChange={(e) => setMaterial(e.target.value.toUpperCase())} placeholder="Material (ej. CMP)" style={{ ...fieldStyle, width: 170, height: 42 }} />
            <span className="tnum" style={{ fontSize: 13, fontWeight: 700 }}>{puente.length ? `Piezas: ${puente.join(", ")}` : "Toca las piezas del puente"}</span>
            <button type="button" disabled={puente.length < 2} style={btnPrimary(puente.length >= 2)} onClick={() => { const v = puenteValido(puente); if (!v.ok) return toast(v.error); add({ teeth: v.teeth, ...(material.trim() ? { sigla: material.trim() } : {}) }); setPuente([]); setMaterial(""); }}>Confirmar puente{puente.length >= 2 ? ` (${puente.length})` : ""}</button>
            {puente.length > 0 && <button type="button" style={btnOutline} onClick={() => setPuente([])}>Limpiar</button>}
          </div>
        )}
        {(kind === "migracion" || kind === "giroversion") && (
          <div role="group" aria-label="Sentido" style={{ display: "flex", gap: 6 }}>
            <button type="button" aria-pressed={dir === -1} onClick={() => setDir(-1)} style={seg(dir === -1)}>← Izquierda</button>
            <button type="button" aria-pressed={dir === 1} onClick={() => setDir(1)} style={seg(dir === 1)}>Derecha →</button>
          </div>
        )}
      </div>
  );
  const palette = <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{catalog}{options}</div>;
  const herramienta = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button type="button" onClick={() => setHerr(true)} style={{ ...btnOutline, justifyContent: "space-between", minHeight: 52, padding: "0 16px" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: swatch(kind) }} />Herramienta: <b>{def.label}</b></span><span style={{ color: "var(--brand-text)" }}>Cambiar</span>
      </button>
      {options}
      {herr && <Modal onClose={() => setHerr(false)} width={560} label="Elegir herramienta" sheet><div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}><b style={{ fontSize: 18 }}>Elegir herramienta</b>{catalog}</div></Modal>}
    </div>
  );
  const vistaSel = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div role="group" aria-label="Zona del odontograma" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        {VISTAS.map((v) => <button key={v.k} type="button" aria-pressed={vista === v.k} onClick={() => setVista(v.k)} style={{ ...seg(vista === v.k), minHeight: 48, flexDirection: "column", justifyContent: "center", gap: 0, lineHeight: 1.2 }}><span>{v.t}</span><span style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>{v.r}</span></button>)}
      </div>
      <button type="button" aria-pressed={vista === "todo"} onClick={() => setVista(vista === "todo" ? "sd" : "todo")} style={{ ...seg(vista === "todo"), justifyContent: "center", minHeight: 40 }}>{vista === "todo" ? "Volver a ver por zonas" : "Ver todo el odontograma (desplaza de lado)"}</button>
    </div>
  );

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 16, flex: 1, minWidth: 160 }}>Odontograma · Norma Técnica</b>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" aria-pressed={which === "initial"} style={seg(which === "initial")} onClick={() => { setWhich("initial"); setSel(null); setPend(null); setPuente([]); }}>Inicial{v2.initial.locked ? " (fijado)" : ""}</button>
          <button type="button" aria-pressed={which === "evolution"} style={seg(which === "evolution")} onClick={() => { setWhich("evolution"); setSel(null); setPend(null); setPuente([]); }}>Evolución del tratamiento</button>
        </div>
      </div>

      {hasLegacy && (
        <div role="alert" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 600 }}>
          <span style={{ flex: 1, minWidth: 220 }}>Este paciente tiene un odontograma del formato anterior (por superficie). Conviértelo a la norma para no perder lo marcado.</span>
          <button type="button" style={{ ...btnOutline, minHeight: 38 }} onClick={() => { const c = desdeAnterior(rec!.t as never, by, new Date().toISOString()); odontogramStore.update((a) => ({ ...a, [p.id]: { ...a[p.id], t: a[p.id].t, v2: { ...emptyV2(), initial: c }, at: Date.now() } })); toast("Convertido a la norma: revisa y fija el odontograma inicial"); }}>Convertir</button>
        </div>
      )}

      {which === "initial" && (
        <div style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>
          {locked
            ? `Fijado el ${labelShort(chart.locked!.at.slice(0, 10))}${chart.locked!.by ? ` por ${chart.locked!.by}` : ""}. Es inalterable (Norma Técnica): los cambios se registran en la evolución del tratamiento.`
            : "Registra solo lo observado en el examen de la primera cita; no incluyas el plan de tratamiento. Al terminar, fíjalo: después ya no se puede modificar."}
        </div>
      )}

      {!locked && wide && palette}
      {!locked && !wide && herramienta}
      {!wide && vistaSel}

      <div style={{ overflowX: "auto", flexShrink: 0, borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)", padding: wide ? 8 : 4, background: "#fff" }}>
        <OdoChart items={chart.items} sel={sel} pend={pend} marked={puente} onTooth={onTooth} onBox={abrirCuadro} vista={wide ? "todo" : vista} />
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "var(--ink-500)" }}>
        <span><b style={{ color: COLOR_HEX.rojo }}>■ Rojo</b>: patología, tratamiento en mal estado o temporal</span>
        <span><b style={{ color: COLOR_HEX.azul }}>■ Azul</b>: tratamiento en buen estado o anomalía</span>
      </div>

      {sel !== null && (def.modo === "forma" || def.modo === "linea") && !locked && (
        <Modal onClose={() => setSel(null)} width={640} label={`Dibujar en el diente ${sel}`} sheet={!wide}>
          <div style={{ padding: 18 }}>
            <OdoEditor key={`${sel}-${kind}-${estado}`} num={sel} kind={kind} estado={estado} onCancel={() => setSel(null)}
              onSave={(d) => { add({ teeth: [sel], ...d }); setSel(null); }} />
          </div>
        </Modal>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <b style={{ fontSize: 14 }}>Hallazgos · {chart.items.length}</b>
        {chart.items.map((f) => (
          <div key={f.id} style={{ display: "flex", gap: "2px 8px", alignItems: "center", flexWrap: "wrap", fontSize: wide ? 13 : 14, padding: wide ? 0 : "6px 0", borderBottom: wide ? "none" : "1px solid var(--line)" }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: COLOR_HEX[colorOf(f)], flexShrink: 0 }} />
            <span className="tnum" style={{ flex: "1 1 200px", minWidth: 0 }}>{textoHallazgo(f)}</span>
            <span style={{ fontSize: 11, color: "var(--ink-500)" }}>{labelShort(f.at.slice(0, 10))}{f.by ? ` · ${f.by.split(" ")[0]}` : ""}</span>
            {!locked && <button type="button" aria-label={`Quitar ${textoHallazgo(f)}`} onClick={() => { save(quitar(chart, f.id, by)); }} style={{ cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontSize: 16, minHeight: 32, fontFamily: "inherit" }}>×</button>}
          </div>
        ))}
        {chart.items.length === 0 && <span style={{ fontSize: 13, color: "var(--ink-500)" }}>Sin hallazgos registrados.</span>}
      </div>

      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 700 }}>Especificaciones
        <textarea value={chart.spec} disabled={locked} onChange={(e) => save({ ...chart, spec: e.target.value })} rows={3} placeholder="Hallazgos que no se pueden registrar gráficamente, piezas con más de una anomalía, tipo de aparatología o prótesis, color del metal de la corona, clasificación de movilidad…" style={{ ...fieldStyle, height: "auto", minHeight: 76, padding: "10px 14px", fontSize: 14, resize: "vertical", fontFamily: "inherit", fontWeight: 400 }} />
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 14, boxShadow: "inset 0 0 0 1px var(--line)" }}>
        <b style={{ fontSize: 14 }}>Observaciones</b>
        <span style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Anota cualquier hallazgo que el odontograma no describe. Cada observación queda con fecha y autor y no se puede borrar; puedes agregarlas también en el odontograma inicial ya fijado.</span>
        {(chart.obs ?? []).map((o) => (
          <div key={o.id} style={{ padding: "8px 10px", borderRadius: 10, background: "var(--surface-2, var(--brand-50))", fontSize: 14, lineHeight: 1.45 }}>
            {o.tooth ? <b className="tnum">Pieza {o.tooth} · </b> : null}{o.text}
            <div style={{ fontSize: 11, color: "var(--ink-500)" }}>{labelShort(o.at.slice(0, 10))}{o.by ? ` · ${o.by}` : ""}</div>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <textarea aria-label="Nueva observación" value={obsText} onChange={(e) => setObsText(e.target.value)} rows={2} placeholder="Ej. Torus palatino; mancha blanquecina en mucosa yugal; exostosis…" style={{ ...fieldStyle, flex: 1, minWidth: 220, height: "auto", minHeight: 64, padding: "10px 14px", fontSize: 14, resize: "vertical", fontFamily: "inherit" }} />
          <input aria-label="Pieza (opcional)" value={obsTooth} inputMode="numeric" onChange={(e) => setObsTooth(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="Pieza (opcional)" style={{ ...fieldStyle, width: 130 }} />
          <button type="button" disabled={!obsText.trim()} onClick={() => { const n = obsTooth ? Number(obsTooth) : undefined; if (n !== undefined && !validTooth(n)) return toast("La pieza no es válida (ej. 16, 36, 55)"); save(observar(chart, obsText, by, n)); setObsText(""); setObsTooth(""); toast("Observación agregada"); }} style={btnPrimary(!!obsText.trim())}>Agregar observación</button>
        </div>
      </div>

      {chart.log.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Registro de cambios ({chart.log.length})</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 6 }}>
            {chart.log.slice().reverse().map((l, i) => <span key={i} className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{labelShort(l.at.slice(0, 10))}{l.by ? ` · ${l.by}` : ""} · {l.text}</span>)}
          </div>
        </details>
      )}

      {isAdmin && which === "initial" && (chart.items.length > 0 || locked) && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 600 }}>
          <span style={{ flex: 1, minWidth: 220 }}>Solo administrador: antes de cualquier cambio se guarda una copia en el histórico y en el archivo del paciente.</span>
          {adminAct === null ? (
            <>
              {locked && <button type="button" style={{ ...btnOutline, minHeight: 38 }} onClick={() => setAdminAct("reabrir")}>Reabrir para modificar</button>}
              <button type="button" style={{ ...btnOutline, minHeight: 38, color: "var(--error-fg)" }} onClick={() => setAdminAct("eliminar")}>Eliminar odontograma inicial</button>
            </>
          ) : (
            <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <b>{adminAct === "reabrir" ? "¿Reabrir el odontograma inicial?" : "¿Eliminar todo el odontograma inicial?"}</b>
              <button type="button" style={{ ...btnOutline, minHeight: 38 }} onClick={() => setAdminAct(null)}>No</button>
              <button type="button" style={{ ...btnPrimary(), minHeight: 38, background: adminAct === "eliminar" ? "var(--error-fg)" : undefined }} onClick={() => {
                const act = adminAct, antes = chart;
                setAdminAct(null);
                void archivar("initial", antes, act === "reabrir" ? "Antes de reabrir" : "Antes de eliminar");
                save(act === "reabrir" ? reabrir(chart, by) : reiniciar(chart, by));
                toast(act === "reabrir" ? "Odontograma inicial reabierto" : "Odontograma inicial eliminado (queda su copia en el histórico)");
              }}>Sí</button>
            </span>
          )}
        </div>
      )}

      {(v2.historial ?? []).length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Histórico de copias ({(v2.historial ?? []).length})</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
            {(v2.historial ?? []).slice().reverse().map((c) => (
              <div key={c.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                <span className="tnum" style={{ flex: 1, minWidth: 220 }}>{labelShort(c.at.slice(0, 10))} · {c.cual === "initial" ? "Inicial" : "Evolución"} · {c.motivo}{c.expedicion ? ` · expedido el ${fechaCorta(c.expedicion)}` : ""}{c.by ? ` · ${c.by.split(" ")[0]}` : ""} · {c.chart.items.length} hallazgos</span>
                <button type="button" style={{ ...btnOutline, minHeight: 34, padding: "0 12px", fontSize: 12 }} onClick={() => abrirImpresion(c.chart, c.cual, c.expedicion ?? c.at.slice(0, 10))}>Ver / imprimir</button>
              </div>
            ))}
          </div>
        </details>
      )}

      {cuadro && (
        <Modal onClose={() => setCuadro(null)} width={420} label="Texto del recuadro" sheet={!wide}>
          <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            <b style={{ fontSize: 18 }}>Recuadro de la pieza {cuadro.n}</b>
            <span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>Escribe lo que necesites (hasta 12 caracteres) y elige el color. {cuadro.id ? "Cambia el texto del hallazgo de este recuadro sin modificar el hallazgo." : "Se agrega como un texto libre de esta pieza."}</span>
            <input id="odo-cuadro" aria-label="Texto del recuadro" autoFocus value={cuadro.text} maxLength={12} onChange={(e) => setCuadro({ ...cuadro, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") guardarCuadro(); }} style={{ ...fieldStyle, fontWeight: 800, color: COLOR_HEX[cuadro.color] }} />
            <div role="group" aria-label="Color" style={{ display: "flex", gap: 6 }}>
              <button type="button" aria-pressed={cuadro.color === "azul"} onClick={() => setCuadro({ ...cuadro, color: "azul" })} style={{ ...seg(cuadro.color === "azul"), flex: 1, justifyContent: "center", background: cuadro.color === "azul" ? COLOR_HEX.azul : "var(--surface)" }}>Azul</button>
              <button type="button" aria-pressed={cuadro.color === "rojo"} onClick={() => setCuadro({ ...cuadro, color: "rojo" })} style={{ ...seg(cuadro.color === "rojo"), flex: 1, justifyContent: "center", background: cuadro.color === "rojo" ? COLOR_HEX.rojo : "var(--surface)" }}>Rojo</button>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              {cuadro.id && cuadro.auto && <button type="button" style={btnOutline} onClick={() => { save(restablecerCuadro(chart, cuadro.id!, by)); setCuadro(null); }}>Restablecer</button>}
              <button type="button" style={btnOutline} onClick={() => setCuadro(null)}>Cancelar</button>
              <button type="button" disabled={!cuadro.id && !cuadro.text.trim()} style={btnPrimary(!!cuadro.id || !!cuadro.text.trim())} onClick={guardarCuadro}>Guardar</button>
            </div>
          </div>
        </Modal>
      )}

      {print !== null && (
        <Modal onClose={() => setPrint(null)} width={420} label="Fecha de expedición" sheet={!wide}>
          <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            <b style={{ fontSize: 18 }}>Fecha de expedición</b>
            <span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>Es la fecha que saldrá en el espacio inferior de la hoja impresa, junto a la firma y sello.</span>
            <input id="odo-exp" type="date" aria-label="Fecha de expedición" value={print} onChange={(e) => setPrint(e.target.value)} style={fieldStyle} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" style={btnOutline} onClick={() => setPrint(null)}>Cancelar</button>
              <button type="button" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(print)} style={btnPrimary(/^\d{4}-\d{2}-\d{2}$/.test(print))} onClick={() => { const f = print; setPrint(null); imprimir(f); }}>Imprimir</button>
            </div>
          </div>
        </Modal>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", flexDirection: wide ? "row" : "column" }}>
        <button type="button" onClick={guardarHistoria} style={btnPrimary()}>Guardar resumen en la historia clínica</button>
        <button type="button" onClick={() => setPrint(todayISO())} style={btnOutline}>Imprimir</button>
        <button type="button" onClick={() => { void archivar(which, chart, "Copia manual"); }} style={btnOutline}>Guardar copia en el archivo del paciente</button>
        {which === "initial" && !locked && chart.items.length > 0 && (confirmLock
          ? <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}><b style={{ color: "var(--error-fg)" }}>Después ya no se podrá modificar. ¿Fijar?</b><button type="button" style={{ ...btnOutline, minHeight: 40 }} onClick={() => setConfirmLock(false)}>No</button><button type="button" style={{ ...btnPrimary(), minHeight: 40, background: "var(--error-fg)" }} onClick={() => { const c = fijar(chart, by); save(c); setConfirmLock(false); toast("Odontograma inicial fijado"); void archivar("initial", c, "Fijado"); }}>Sí, fijar</button></span>
          : <button type="button" onClick={() => setConfirmLock(true)} style={btnOutline}>Fijar odontograma inicial</button>)}
      </div>
    </>
  );
}
