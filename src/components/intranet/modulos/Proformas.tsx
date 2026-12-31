"use client";
import { useMemo, useState } from "react";
import { btnOutline, btnPrimary, fieldStyle } from "@/components/ui/kit";
import { addItems, type PlanItem, plansStore, qtyName } from "@/lib/clinical";
import { labelShort, todayISO } from "@/lib/dates";
import { FREE_ONLY_MSG, activeServices, freeServiceOf, mediaStore, parsePrice, resolveMedia, sessionValue, useMedia } from "@/lib/media";
import { modStore, uid, useMod } from "@/lib/mod";
import { patientsStore, samePatientName } from "@/lib/patients";
import { type Proforma, type ProformaLine, type ProformaPlan, limpiar, lineTotal, planName, planTotal, proformaHtml, validateProforma } from "@/lib/proformas";
import { useBrand } from "@/lib/brand";
import { useReadOnly } from "@/lib/readonly";
import { currentUser, sessionStore } from "@/lib/session";
import { toast } from "@/lib/toast";
import { G, ModuleLayout, N, type Row } from "./kit";

const money = (n: number) => "S/ " + n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const newLine = (): ProformaLine => ({ id: uid(), qty: 1, desc: "", unit: 0 });
const newPlan = (i: number): ProformaPlan => ({ id: uid(), name: planName(i), lines: [newLine()] });
type Sel = null | { mode: "new" } | { id: string };

/** Proformas: el presupuesto que hoy se escribe en Word (Plan A, Plan B…), con totales automáticos y hoja lista para imprimir con el membrete de la clínica. */
export function Proformas() {
  const { data: d } = useMod();
  const list = d.proformas ?? [];
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);
  const rows: Row[] = list.filter((p) => !q.trim() || `${p.patient} ${p.plans.map((x) => x.name).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()))
    .slice().sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at))
    .map((p) => ({ id: p.id, t: p.patient, sub: `${labelShort(p.date)} · ${p.plans.map((x) => `${x.name} ${money(planTotal(x))}`).join(" · ")}`, badge: `${p.plans.length} ${p.plans.length === 1 ? "plan" : "planes"}`, tone: p.plans.length > 1 ? G : N }));
  const cur = sel && "id" in sel ? list.find((p) => p.id === sel.id) : undefined;
  return (
    <ModuleLayout title="Proformas" sub={`${list.length} ${list.length === 1 ? "proforma" : "proformas"}`}
      kpis={[{ l: "Proformas", v: String(list.length) }, { l: "Este mes", v: String(list.filter((p) => p.date.slice(0, 7) === todayISO().slice(0, 7)).length) }]}
      chips={[]} chip={0} onChip={() => {}} query={q} onQuery={setQ} cta="Nueva proforma" onCta={() => setSel({ mode: "new" })} rows={rows}
      emptyHint="Aún no hay proformas. Crea una: elige al paciente, arma el Plan A (y los que quieras) y se imprime con el membrete de la clínica."
      onOpen={(id) => setSel({ id })} onClose={() => setSel(null)} panelTitle={sel && "mode" in sel ? "Nueva proforma" : cur ? cur.patient : ""}
      panel={sel && "mode" in sel ? <Editor onDone={() => setSel(null)} /> : cur ? <Editor key={cur.id} rec={cur} onDone={() => setSel(null)} /> : null} />
  );
}

function Editor({ rec, onDone }: { rec?: Proforma; onDone: () => void }) {
  const { data: d } = useMod();
  const [patients] = patientsStore.useStore();
  const [session] = sessionStore.useStore();
  const user = currentUser(session, d);
  const ro = useReadOnly();
  const media = useMedia();
  const brand = useBrand();
  const services = useMemo(() => activeServices(media), [media]);
  const [f, setF] = useState<Proforma>(() => rec ?? { id: uid(), date: todayISO(), patient: "", plans: [newPlan(0)], note: "", at: new Date().toISOString() });
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);
  const patched = (fn: (x: Proforma) => Proforma) => { setF(fn); setErr(""); };
  const patient = patients.find((p) => samePatientName(f.patient, p.name) || samePatientName(p.name, f.patient));
  const setPlan = (id: string, fn: (p: ProformaPlan) => ProformaPlan) => patched((x) => ({ ...x, plans: x.plans.map((p) => (p.id === id ? fn(p) : p)) }));
  const setLine = (pid: string, lid: string, patch: Partial<ProformaLine>) => setPlan(pid, (p) => ({ ...p, lines: p.lines.map((l) => (l.id === lid ? { ...l, ...patch } : l)) }));
  const priceOf = (desc: string) => { const s = services.find((x) => x.name.toLowerCase() === desc.trim().toLowerCase()); const v = s ? sessionValue(s) : NaN; const t = s ? parsePrice(s.price) : NaN; return Number.isFinite(t) ? t : Number.isFinite(v) ? v : 0; };

  function save() {
    const clean = limpiar({ ...f, ...(patient ? { patientId: patient.id } : { patientId: undefined }), ...(user?.nom ? { by: user.nom } : {}) });
    const e = validateProforma(clean);
    if (e) return setErr(e);
    modStore.update((m) => ({ ...m, proformas: rec ? (m.proformas ?? []).map((p) => (p.id === rec.id ? clean : p)) : [clean, ...(m.proformas ?? [])] }));
    toast(rec ? "Proforma actualizada" : "Proforma guardada");
    onDone();
  }
  function imprimir() {
    const clean = limpiar(f);
    const e = validateProforma(clean);
    if (e) return setErr(e);
    const w = window.open("", "_blank");
    if (!w) return toast("Permite ventanas emergentes para imprimir");
    w.document.write(proformaHtml(clean, { clinic: brand.name, ...(media.img.logoL ? { logo: media.img.logoL } : {}), ...(brand.address ? { address: brand.address } : {}), ...((brand.whatsapp || brand.phone) ? { phone: brand.whatsapp || brand.phone } : {}) }));
    w.document.close();
  }
  function alPlan(pl: ProformaPlan) {
    if (!patient) return toast("Para pasarla al plan de tratamiento, el paciente debe estar registrado en Pacientes");
    const lines = pl.lines.filter((l) => l.desc.trim());
    if (!lines.length) return;
    // S/ 0 solo para los servicios marcados «Sin costo».
    const services = resolveMedia(mediaStore.get()).services;
    const zero = lines.find((l) => !(lineTotal(l) > 0) && !freeServiceOf(services, l.desc));
    if (zero) return toast(`«${zero.desc}» está en S/ 0. ${FREE_ONLY_MSG}`);
    const items: PlanItem[] = lines.map((l) => ({ id: uid(), name: qtyName(l.desc, l.qty), total: 1, done: 0, price: lineTotal(l), paid: 0, at: todayISO(), ...(!(lineTotal(l) > 0) ? { free: true } : {}) }));
    plansStore.update((all) => ({ ...all, [patient.id]: addItems(all[patient.id], items) }));
    toast(`${pl.name} agregado al plan de tratamiento de ${patient.name} (${items.length} ${items.length === 1 ? "tratamiento" : "tratamientos"}, 1 sesión cada uno: ajústalas en el plan)`);
  }
  const num = (v: string) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? n : 0; };
  const inp = { ...fieldStyle, height: 42, fontSize: 15 };
  const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 700 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
      <label style={lbl}>Paciente
        <input id="pf-paciente" list="pf-pacientes" value={f.patient} onChange={(e) => patched((x) => ({ ...x, patient: e.target.value }))} placeholder="Nombre del paciente" style={inp} autoComplete="off" />
        <datalist id="pf-pacientes">{patients.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        <span style={{ fontSize: 12, fontWeight: 500, color: "var(--ink-500)" }}>{patient ? "Paciente registrado: podrás pasar un plan a su plan de tratamiento." : "Puedes escribir cualquier nombre aunque aún no esté registrado."}</span>
      </label>
      <label style={lbl}>Fecha
        <input id="pf-fecha" type="date" value={f.date} onChange={(e) => patched((x) => ({ ...x, date: e.target.value || todayISO() }))} style={inp} />
      </label>

      {f.plans.map((pl, pi) => (
        <div key={pl.id} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: 14, boxShadow: "inset 0 0 0 1.5px var(--brand-200)" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input aria-label={`Nombre del plan ${pi + 1}`} value={pl.name} onChange={(e) => setPlan(pl.id, (p) => ({ ...p, name: e.target.value }))} style={{ ...inp, fontWeight: 800, flex: 1 }} />
            {f.plans.length > 1 && <button type="button" aria-label={`Quitar ${pl.name}`} onClick={() => patched((x) => ({ ...x, plans: x.plans.filter((p) => p.id !== pl.id) }))} style={{ cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontSize: 13, fontFamily: "inherit", minHeight: 42 }}>Quitar plan</button>}
          </div>
          {pl.lines.map((l) => (
            <div key={l.id} style={{ display: "flex", flexDirection: "column", gap: 8, paddingBottom: 10, borderBottom: "1px solid var(--line)" }}>
              <label style={lbl}>Tratamiento<input list="pf-servicios" value={l.desc} onChange={(e) => { const desc = e.target.value; setLine(pl.id, l.id, { desc, ...(l.unit === 0 && priceOf(desc) > 0 ? { unit: priceOf(desc) } : {}) }); }} placeholder="Ej. Coronas metal porcelana" style={inp} aria-label="Tratamiento" /></label>
              <div style={{ display: "grid", gridTemplateColumns: "70px 110px minmax(0,1fr)", gap: 8, alignItems: "end" }}>
                <label style={lbl}>Piezas<input inputMode="numeric" value={l.qty || ""} onChange={(e) => setLine(pl.id, l.id, { qty: Math.max(0, Math.floor(num(e.target.value))) })} className="tnum" style={inp} aria-label="Número de piezas" /></label>
                <label style={lbl}>Precio unit.<input inputMode="decimal" value={l.unit || ""} onChange={(e) => setLine(pl.id, l.id, { unit: Math.max(0, num(e.target.value)) })} className="tnum" style={inp} aria-label="Precio unitario" /></label>
                <div style={{ textAlign: "right" }}><div style={{ fontSize: 11, color: "var(--ink-500)", fontWeight: 700 }}>Total</div><b className="tnum" style={{ fontSize: 16 }}>{money(lineTotal(l))}</b></div>
              </div>
              {pl.lines.length > 1 && <button type="button" onClick={() => setPlan(pl.id, (p) => ({ ...p, lines: p.lines.filter((x) => x.id !== l.id) }))} style={{ alignSelf: "flex-start", cursor: "pointer", border: 0, background: "transparent", color: "var(--error-fg)", fontWeight: 700, fontSize: 12, fontFamily: "inherit", padding: 0 }}>Quitar fila</button>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
            <button type="button" onClick={() => setPlan(pl.id, (p) => ({ ...p, lines: [...p.lines, newLine()] }))} style={{ ...btnOutline, minHeight: 40 }}>+ Agregar tratamiento</button>
            <b className="tnum" style={{ fontSize: 17 }}>TOTAL {money(planTotal(pl))}</b>
          </div>
          {rec && !ro && <button type="button" onClick={() => alPlan(pl)} style={{ ...btnOutline, minHeight: 38, fontSize: 13 }}>Pasar {pl.name} al plan de tratamiento del paciente</button>}
        </div>
      ))}
      <datalist id="pf-servicios">{services.map((s) => <option key={s.name} value={s.name} />)}</datalist>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => patched((x) => ({ ...x, plans: [...x.plans, newPlan(x.plans.length)] }))} style={btnOutline}>+ Agregar otro plan</button>
        <button type="button" onClick={() => patched((x) => { const last = x.plans[x.plans.length - 1]; return last ? { ...x, plans: [...x.plans, { id: uid(), name: planName(x.plans.length), lines: last.lines.map((l) => ({ ...l, id: uid() })) }] } : x; })} style={btnOutline}>Duplicar el último plan</button>
      </div>
      <label style={lbl}>Notas (forma de pago, validez…) · opcional
        <textarea value={f.note} onChange={(e) => patched((x) => ({ ...x, note: e.target.value }))} rows={3} placeholder="Ej. Se puede pagar en cuotas. Proforma válida por 30 días." style={{ ...fieldStyle, height: "auto", minHeight: 76, padding: "10px 14px", fontSize: 14, resize: "vertical", fontFamily: "inherit", fontWeight: 400 }} />
      </label>
    </fieldset>
      {err && <div role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 600 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {!ro && <button type="button" onClick={save} style={btnPrimary()}>{rec ? "Guardar cambios" : "Guardar proforma"}</button>}
        <button type="button" onClick={imprimir} style={btnOutline}>Imprimir / guardar en PDF</button>
        {rec && !ro && (sure
          ? <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13 }}><b style={{ color: "var(--error-fg)" }}>¿Eliminar esta proforma?</b><button type="button" style={{ ...btnOutline, minHeight: 40 }} onClick={() => setSure(false)}>No</button><button type="button" style={{ ...btnPrimary(), minHeight: 40, background: "var(--error-fg)" }} onClick={() => { modStore.update((m) => ({ ...m, proformas: (m.proformas ?? []).filter((p) => p.id !== rec.id) })); toast("Proforma eliminada"); onDone(); }}>Sí, eliminar</button></span>
          : <button type="button" onClick={() => setSure(true)} style={{ ...btnOutline, color: "var(--error-fg)" }}>Eliminar</button>)}
      </div>
    </div>
  );
}
