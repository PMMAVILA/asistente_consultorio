"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import Icon from "@/components/ui/Icon";
import { CloseBtn, Modal, btnOutline, btnPrimary, chipStyle, fieldStyle, labelStyle } from "@/components/ui/kit";
import { agendaStore } from "@/lib/agenda-store";
import MaterialsDialog from "../agenda/MaterialsDialog";
import { inProgress } from "@/lib/attention";
import { type PlanItem, addItems, qtyOf, qtyName, initialDue, anamnesisStore, emptyAnam, filesStore, itemBalance, discountItems, payItem, planItems, plansStore, sessionPrice, suggestedPayment } from "@/lib/clinical";
import { useMediaQuery } from "@/lib/media-query";
import { FREE_ONLY_MSG, activeServices, initials, isFreeItem, mediaStore, parsePrice, resolveMedia, serviceSessions, useMedia } from "@/lib/media";
import { matUseOf } from "@/lib/materials";
import { modStore, uid } from "@/lib/mod";
import { type Patient, patientOf, patientsStore } from "@/lib/patients";
import { PAY_METHODS, type PayMethod, addPayments, money } from "@/lib/payments";
import { atOnDay } from "@/lib/finance";
import { type Appt, apptWhenShort } from "@/lib/agenda";
import { apptCode, todaysApptOf } from "@/lib/receipts";
import { toast } from "@/lib/toast";
import { labelDate, todayISO } from "@/lib/dates";
import DiscountSection, { useChargeDiscount } from "../DiscountSection";
import { discountLines } from "@/lib/charge-discount";
import { commitDiscount } from "@/lib/discounts";
import { ageOn, docLine, guardianError, guardianLine, isMinorRecord } from "@/lib/age";
import { docLabel, docTypeOf } from "@/lib/doc-types";
import { useBrand } from "@/lib/brand";
import { consentHtml, isConsentFile } from "@/lib/consent";
import { Anamnesis } from "./Anamnesis";
import AtencionBanner from "./AtencionBanner";
import NewPatientDialog from "./NewPatientDialog";
import { Odontograma } from "./Odontograma";
import { type PlanSeed, TabArchivos, TabDatos, TabHistoria, TabPagos, TabPlan } from "./tabs";
import s from "./pac.module.css";

type TabKey = "hist" | "anam" | "odo" | "datos" | "plan" | "files" | "pagos";
const TABS: [TabKey, string][] = [["hist", "Historia clínica"], ["anam", "Historia inicial"], ["odo", "Odontograma"], ["datos", "Datos"], ["plan", "Plan de tratamiento"], ["files", "Archivos"], ["pagos", "Pagos"]];
type Modal = null | "new" | "plan" | "pay";

export default function Pacientes() {
  const params = useSearchParams();
  const router = useRouter();
  const [{ appts }] = agendaStore.useStore();
  const wide = useMediaQuery("(min-width: 900px)");
  const [patients] = patientsStore.useStore();
  const [anam] = anamnesisStore.useStore();
  const [plans] = plansStore.useStore();
  const [files] = filesStore.useStore();
  const brand = useBrand();
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<number | null>(() => {
    const id = Number(params.get("id"));
    return id && patients.some((p) => p.id === id) ? id : (patients[0]?.id ?? null);
  });
  const [view, setView] = useState<"list" | "detail">(params.get("id") ? "detail" : "list");
  const [tab, setTab] = useState<TabKey>("hist");
  const [matsFor, setMatsFor] = useState<{ a: Appt; finish: boolean } | null>(null);
  const [modal, setModal] = useState<Modal>(params.get("nuevo") ? "new" : null);
  /** tratamientos sugeridos al crear el seguimiento clínico desde un plan de pago */
  const [seed, setSeed] = useState<PlanSeed[] | undefined>();
  const [payFor, setPayFor] = useState<string | undefined>();
  /** se llegó desde "Iniciar atención" de la agenda: la nota clínica queda lista para escribir */
  const fromAgenda = !!params.get("atencion");

  const ql = q.trim().toLowerCase();
  const list = patients.filter((p) => !ql || `${p.name} ${p.dni} ${p.phone}`.toLowerCase().includes(ql));
  const cur = patients.find((p) => p.id === selId) ?? null;
  const todayStr = todayISO();
  const curV = cur ? anam[cur.id]?.v : undefined;
  const curAge = curV?.fnac ? ageOn(curV.fnac, todayStr) : null;
  const curGuardian = guardianLine(curV, todayStr);
  const consentSigned = cur ? (files[cur.id] ?? []).filter((f) => isConsentFile(f.n)).at(-1) : undefined;
  function printConsent() {
    if (!cur) return;
    const minor = !!curV && isMinorRecord(curV, todayStr);
    if (minor && curV && guardianError(curV)) return toast("Paciente menor de edad: registra primero al apoderado en su Historia inicial");
    const w = window.open("", "_blank");
    if (!w) return toast("Permite ventanas emergentes para imprimir");
    const pend = planItems(plans[cur.id]).filter((it) => it.done < it.total).map((it) => it.name);
    w.document.write(consentHtml({
      clinic: brand.name, ruc: brand.ruc, address: brand.address, date: labelDate(todayStr), treatments: pend,
      patient: { name: cur.name, doc: docLine(cur), age: curAge },
      ...(minor && curV ? { guardian: { name: (curV.apo_nom ?? "").trim().replace(/\s+/g, " "), doc: `${docLabel(curV.apo_tipo)} ${(curV.apo_dni ?? "").toUpperCase()}` } } : {}),
    }));
    w.document.close();
  }
  const showList = wide || view === "list";
  const showDetail = wide || view === "detail";
  const [mod] = modStore.useStore();
  // Cita a la que se le puede liquidar materiales desde la ficha: la que está en curso o la última atendida sin liquidar.
  const matTarget = cur ? appts.filter((a) => patientOf([cur], a) && a.t0 && !matUseOf(mod.mats, a.id)).sort((x, y) => y.date.localeCompare(x.date) || y.slot - x.slot)[0] : undefined;
  const running = cur ? appts.find((a) => inProgress(a) && patientOf([cur], a)) : undefined;

  return (
    <div className={s.page}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-.02em", margin: 0 }}>Pacientes</h1>
          <div style={{ color: "var(--ink-500)", fontSize: 14 }}>{patients.length} registrados · incluye los creados desde la agenda y la reserva web</div>
        </div>
        <button type="button" onClick={() => setModal("new")} style={{ ...btnPrimary(), whiteSpace: "nowrap", minHeight: 46 }}>+ Nuevo paciente</button>
      </div>

      <div className={s.grid}>
        {showList && (
          <div className={s.list}>
            <div style={{ padding: 14 }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar paciente" placeholder="Buscar por nombre, DNI o celular" style={{ ...fieldStyle, height: 44, fontSize: 14 }} />
            </div>
            <div style={{ flex: 1, overflow: "auto" }}>
              {list.map((p) => (
                <button key={p.id} type="button" onClick={() => { setSelId(p.id); setView("detail"); }} aria-current={p.id === selId}
                  style={{ cursor: "pointer", display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", border: 0, borderTop: "1px solid var(--line)", background: p.id === selId ? "var(--brand-50)" : "transparent", width: "100%", textAlign: "left", color: "inherit", fontFamily: "inherit" }}>
                  <span style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--brand-100)", color: "var(--brand-800)", fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{initials(p.name)}</span>
                  <div style={{ flex: 1, fontSize: 14, minWidth: 0 }}>
                    <b>{p.name}</b>
                    <div className="tnum" style={{ fontSize: 12, color: "var(--ink-500)" }}>{p.dni ? docLine(p) : "sin documento"} · {p.phone || "sin celular"}</div>
                  </div>
                  {p.web && <span style={{ padding: "3px 8px", borderRadius: 999, background: "var(--info-bg)", color: "var(--info-fg)", fontSize: 12, fontWeight: 700 }}>Web</span>}
                </button>
              ))}
              {list.length === 0 && <div style={{ padding: 30, textAlign: "center", color: "var(--ink-500)", fontSize: 14 }}>Sin resultados. Crea un paciente nuevo.</div>}
            </div>
          </div>
        )}

        {showDetail && (
          <div className={s.detail}>
            {!cur ? (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink-500)" }}>Selecciona un paciente</div>
            ) : (
              <>
                <button type="button" className={s.back} onClick={() => setView("list")}>
                  <Icon name="arrow-left" />Pacientes<span style={{ color: "var(--ink-900)", fontWeight: 800, marginLeft: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>· {cur.name}</span>
                </button>
                <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ width: 60, height: 60, borderRadius: "50%", background: "var(--brand-100)", color: "var(--brand-800)", fontSize: 21, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{initials(cur.name)}</span>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontSize: 24, fontWeight: 800 }}>{cur.name}</div>
                    <div className="tnum" style={{ color: "var(--ink-500)", fontSize: 14 }}>{docLine(cur)}{curAge !== null ? ` · ${curAge} años` : ""} · {cur.phone || "sin celular"}{cur.email ? ` · ${cur.email}` : ""}</div>
                    {curGuardian && <div style={{ fontSize: 13, fontWeight: 700, color: curGuardian.endsWith("registrarlo") ? "var(--error-fg)" : "var(--ink-900)" }}>{curGuardian}</div>}
                    <div style={{ fontSize: 12, fontWeight: 700, color: consentSigned ? "var(--success-fg, var(--ink-900))" : "var(--ink-500)" }}>{consentSigned ? `Consentimiento firmado: ${labelDate(consentSigned.date)}` : "Sin consentimiento firmado guardado"}</div>
                    {cur.dni && !docTypeOf(cur) && <div style={{ fontSize: 12, fontWeight: 700, color: "var(--warning-fg)" }}>Falta el tipo de documento: complétalo en la pestaña Datos.</div>}
                  </div>
                  {matTarget && !running && <button type="button" onClick={() => setMatsFor({ a: matTarget, finish: false })} style={{ cursor: "pointer", padding: "12px 16px", borderRadius: 12, border: 0, boxShadow: "inset 0 0 0 1.5px var(--brand-300, var(--line))", background: "transparent", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", fontFamily: "inherit" }}>Liquidar materiales</button>}
                  <button type="button" onClick={printConsent} style={{ cursor: "pointer", padding: "12px 16px", borderRadius: 12, border: 0, boxShadow: "inset 0 0 0 1.5px var(--brand-300, var(--line))", background: "transparent", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", fontFamily: "inherit" }}>Consentimiento</button>
                  <Link href={`/intranet/agenda?nueva=${encodeURIComponent(cur.name)}`} style={{ padding: "12px 16px", borderRadius: 12, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, fontSize: 14, whiteSpace: "nowrap" }}>Nueva cita</Link>
                </div>
                {running && (
                  <AtencionBanner a={running} onAddTreatment={() => { setSeed(undefined); setModal("plan"); }} onBack={() => router.push("/intranet/agenda")} onFinish={() => setMatsFor({ a: running, finish: true })} onMaterials={matUseOf(mod.mats, running.id) ? undefined : () => setMatsFor({ a: running, finish: false })} />
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {cur.alerts.map((a) => (
                    <span key={a} style={{ padding: "7px 12px", borderRadius: 999, background: "var(--error-bg)", color: "var(--error-fg)", fontSize: 13, fontWeight: 700, display: "inline-flex", gap: 6, alignItems: "center" }}><Icon name="triangle-alert" size={14} />{a}</span>
                  ))}
                  {cur.alerts.length === 0 && <span style={{ fontSize: 13, color: "var(--ink-500)" }}>Sin alertas médicas registradas</span>}
                  {!(anam[cur.id] ?? emptyAnam()).done && (
                    <button type="button" onClick={() => setTab("anam")} style={{ cursor: "pointer", minHeight: 36, display: "flex", alignItems: "center", padding: "0 12px", borderRadius: 999, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 700, border: 0, fontFamily: "inherit" }}>Historia inicial pendiente · completar</button>
                  )}
                </div>
                <div className={s.tabs} role="tablist">
                  {TABS.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={s.tab} onClick={() => setTab(k)}>{t}</button>)}
                </div>

                {tab === "hist" && <TabHistoria p={cur} autoFocus={fromAgenda} />}
                {tab === "anam" && <Anamnesis p={cur} onGoPlan={() => { setSeed(undefined); setModal("plan"); }} />}
                {tab === "odo" && <Odontograma p={cur} onSaved={() => setTab("hist")} />}
                {tab === "datos" && <TabDatos p={cur} />}
                {tab === "plan" && <TabPlan p={cur} plan={plans[cur.id]} onCreate={(sd) => { setSeed(sd); setModal("plan"); }} onPay={(id) => { setPayFor(id); setModal("pay"); }} />}
                {tab === "files" && <TabArchivos p={cur} />}
                {tab === "pagos" && <TabPagos p={cur} onPay={() => { setPayFor(undefined); setModal("pay"); }} />}
              </>
            )}
          </div>
        )}
      </div>

      {matsFor && <MaterialsDialog a={matsFor.a} finish={matsFor.finish} sheet={!wide} onClose={() => setMatsFor(null)} />}
      {modal === "new" && <NewPatientDialog sheet={!wide} onClose={() => setModal(null)} toastText="Paciente creado · completa la historia inicial" onCreated={(np) => { setSelId(np.id); setView("detail"); setTab("anam"); }} />}
      {modal === "plan" && cur && <PlanDialog p={cur} seed={seed} sheet={!wide} onClose={() => setModal(null)} onCreated={() => setTab("plan")} />}
      {modal === "pay" && cur && <PayDialog key={payFor ?? "libre"} p={cur} itemId={payFor} sheet={!wide} onClose={() => setModal(null)} onSaved={() => setTab(payFor ? "plan" : "pagos")} />}
    </div>
  );
}

// ───────────── Diálogos ─────────────

function Frame({ title, onClose, sheet, children }: { title: string; onClose: () => void; sheet: boolean; children: React.ReactNode }) {
  return (
    <Modal onClose={onClose} width={520} label={title} sheet={sheet}>
      <div style={{ padding: 26, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b style={{ fontSize: 22 }}>{title}</b><CloseBtn onClick={onClose} /></div>
        {children}
      </div>
    </Modal>
  );
}
const border = (ok: boolean, tried: boolean) => (tried && !ok ? "2px solid var(--error-fg)" : "1px solid var(--line)");

interface PlanRow { key: number; name: string; total: string; price: string; /** cantidad de unidades iguales (por ejemplo, 2 carillas) */ qty?: string; /** pago inicial pactado */ initial?: string; /** el precio se calculó solo (valor por sesión × sesiones) y no se editó a mano */ auto?: boolean }

/** Crea el plan del paciente o le agrega tratamientos: cada uno con sus controles previstos y su precio total. */
function PlanDialog({ p, seed, sheet, onClose, onCreated }: { p: Patient; seed?: PlanSeed[]; sheet: boolean; onClose: () => void; onCreated: () => void }) {
  const media = useMedia();
  const existing = plansStore.get()[p.id];
  const [rows, setRows] = useState<PlanRow[]>(() => (seed?.length ? seed.map((x, k) => ({ key: k + 1, name: x.name, total: String(x.total), price: String(x.price) })) : [{ key: 1, name: "", total: "12", price: "" }]));
  const [tried, setTried] = useState(false);
  const svOf = (name: string) => activeServices(media).find((x) => x.name === name);
  // S/ 0 solo para un servicio marcado «Sin costo»; cualquier otro tratamiento necesita un precio mayor a 0.
  const freeRow = (r: PlanRow) => svOf(r.name)?.free === true;
  const priceOk = (r: PlanRow) => (freeRow(r) ? parseFloat(r.price) === 0 : parseFloat(r.price) > 0);
  const valid = (r: PlanRow) => r.name.trim().length > 2 && parseInt(r.total, 10) > 0 && priceOk(r) && !(parseFloat(r.initial ?? "") > 0 && parseFloat(r.initial ?? "") >= parseFloat(r.price));
  const patch = (key: number, x: Partial<PlanRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...x } : r)));
  function pick(key: number, name: string) {
    // El precio del servicio es el total del tratamiento y trae su número de sesiones (cada sesión vale precio ÷ sesiones).
    const sv = svOf(name);
    patch(key, { name, ...(sv?.free ? { price: "0", total: String(serviceSessions(sv)), initial: "", auto: true } : sv && parsePrice(sv.price) > 0 ? { price: String(parsePrice(sv.price)), total: String(serviceSessions(sv)), initial: sv.initial ? String(sv.initial) : "", auto: true } : { auto: false }) });
  }
  const setTotal = (key: number, total: string) => patch(key, { total });
  function save() {
    if (!rows.every(valid)) return setTried(true);
    // Con cantidad mayor a 1 es un solo tratamiento («Carillas ×2») con el precio y el pago inicial multiplicados; las sesiones no cambian (las define el odontólogo).
    const items = rows.map((r): PlanItem => { const k = qtyOf(r.qty); return { id: uid(), name: qtyName(r.name, k), total: parseInt(r.total, 10), done: 0, price: Math.round(parseFloat(r.price) * k * 100) / 100, paid: 0, at: todayISO(), ...(freeRow(r) ? { free: true } : parseFloat(r.initial ?? "") > 0 ? { initial: Math.round(parseFloat(r.initial!) * k * 100) / 100 } : {}) }; });
    plansStore.update((all) => ({ ...all, [p.id]: addItems(all[p.id], items) }));
    onCreated();
    onClose();
    toast(items.length > 1 ? `${items.length} tratamientos agregados (un plan de sesiones por cada uno)` : existing ? "Tratamiento agregado al plan" : "Plan creado");
  }
  const input = (ok: boolean): React.CSSProperties => ({ ...fieldStyle, height: 46, fontSize: 15, border: border(ok, tried) });
  return (
    <Frame title={existing ? "Agregar tratamientos al plan" : "Crear plan de tratamiento"} onClose={onClose} sheet={sheet}>
      {rows.map((r, k) => (
        <div key={r.key} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
          <label style={labelStyle}>Tratamiento {rows.length > 1 ? k + 1 : ""}
            <select value={activeServices(media).some((x) => x.name === r.name) ? r.name : r.name ? "__otro" : ""} onChange={(e) => (e.target.value !== "__otro" ? pick(r.key, e.target.value) : patch(r.key, { name: " ", auto: false }))} style={input(r.name.trim().length > 2)}>
              <option value="" disabled>Elige un servicio…</option>
              {activeServices(media).map((x) => <option key={x.id} value={x.name}>{x.name} · {money(parsePrice(x.price) || 0)} · {serviceSessions(x)} {serviceSessions(x) === 1 ? "sesión" : "sesiones"}</option>)}
              <option value="__otro">Otro tratamiento (escribir)</option>
            </select>
            {r.name !== "" && !activeServices(media).some((x) => x.name === r.name) && <input aria-label="Nombre del tratamiento" value={r.name.trim() === "" ? "" : r.name} onChange={(e) => patch(r.key, { name: e.target.value, auto: false })} placeholder="Nombre del tratamiento" style={{ ...input(r.name.trim().length > 2), marginTop: 6 }} />}
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <label style={labelStyle}>Cantidad<input aria-label="Cantidad de tratamientos iguales" value={r.qty ?? "1"} inputMode="numeric" onChange={(e) => patch(r.key, { qty: e.target.value.replace(/\D/g, "").slice(0, 2) })} onBlur={() => patch(r.key, { qty: String(qtyOf(r.qty)) })} style={input(true)} /></label>
            <label style={labelStyle}>N.° de sesiones<input value={r.total} inputMode="numeric" onChange={(e) => setTotal(r.key, e.target.value)} style={input(parseInt(r.total, 10) > 0)} /></label>
            <label style={labelStyle}>Pago inicial (S/)<input value={r.initial ?? ""} inputMode="decimal" placeholder="Opcional" onChange={(e) => patch(r.key, { initial: e.target.value })} style={input(!(parseFloat(r.initial ?? "") >= parseFloat(r.price)))} /></label>
            <label style={labelStyle}>{qtyOf(r.qty) > 1 ? "Precio de cada uno (S/)" : "Precio total (S/)"}{parseFloat(r.price) > 0 && parseInt(r.total, 10) > 0 ? <span className="tnum" style={{ fontWeight: 400, color: "var(--ink-500)" }}> · {money(Math.round((parseFloat(r.price) * qtyOf(r.qty) / parseInt(r.total, 10)) * 100) / 100)} por sesión</span> : null}<input value={r.price} inputMode="decimal" readOnly={freeRow(r)} onChange={(e) => patch(r.key, { price: e.target.value, auto: false })} style={input(priceOk(r))} /></label>
          </div>
          {freeRow(r) ? <div role="status" style={{ fontSize: 13, color: "var(--ink-500)" }}>Servicio sin costo (entrega gratuita) · S/ 0</div> : parseFloat(r.price) === 0 ? <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)" }}>{FREE_ONLY_MSG}</div> : null}
          {qtyOf(r.qty) > 1 && parseFloat(r.price) > 0 && <div className="tnum" role="status" style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.5 }}>Se creará <b style={{ color: "var(--ink-900)" }}>{qtyName(r.name.trim() || "Tratamiento", qtyOf(r.qty))}</b> · {qtyOf(r.qty)} × {money(parseFloat(r.price))} = <b style={{ color: "var(--ink-900)" }}>{money(Math.round(qtyOf(r.qty) * parseFloat(r.price) * 100) / 100)}</b></div>}
          {rows.length > 1 && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} style={{ alignSelf: "flex-start", cursor: "pointer", background: "transparent", border: 0, color: "var(--error-fg)", fontWeight: 700, fontSize: 13, minHeight: 32, fontFamily: "inherit" }}>Quitar este tratamiento</button>}
        </div>
      ))}
      <button type="button" onClick={() => setRows((rs) => [...rs, { key: Math.max(...rs.map((x) => x.key)) + 1, name: "", total: "1", price: "" }])} style={{ ...btnOutline, alignSelf: "flex-start" }}>+ Otro tratamiento</button>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <button type="button" onClick={onClose} style={btnOutline}>Cancelar</button>
        <button type="button" onClick={save} style={btnPrimary()}>{existing ? "Agregar al plan" : "Crear plan"}</button>
      </div>
    </Frame>
  );
}

interface PayLineState { on: boolean; amount: string }

/** Registrar pago desde la ficha: uno o varios tratamientos en un mismo cobro, asociados a una cita (un solo comprobante por cita). */
function PayDialog({ p, itemId, sheet, onClose, onSaved }: { p: Patient; itemId?: string; sheet: boolean; onClose: () => void; onSaved: () => void }) {
  const items = planItems(plansStore.get()[p.id]);
  const appts = agendaStore.get().appts.filter((a) => a.p === p.name && !["cancelada", "bloqueo", "no-show", "reprogramada"].includes(a.st)).sort((x, y) => y.date.localeCompare(x.date) || y.slot - x.slot).slice(0, 8);
  const [apptId, setApptId] = useState<string>(() => { const t = todaysApptOf(appts, p.name, todayISO()); return t ? String(t.id) : ""; });
  const services = resolveMedia(mediaStore.get()).services;
  const suggested = (x: PlanItem) => (isFreeItem(x, services) ? "0" : String(suggestedPayment(x) || ""));
  const [lines, setLines] = useState<Record<string, PayLineState>>(() => {
    const o: Record<string, PayLineState> = {};
    for (const x of items) o[x.id] = { on: x.id === itemId, amount: suggested(x) };
    return o;
  });
  const [method, setMethod] = useState<PayMethod>("Efectivo");
  const [day, setDay] = useState(todayISO());
  const [tried, setTried] = useState(false);
  const num = (v: string) => parseFloat(v.replace(",", "."));
  // S/ 0 solo vale para un tratamiento sin costo (canastas o beneficios a colaboradores); en uno con precio el cobro debe ser mayor a 0.
  const amountOk = (it: PlanItem | undefined, v: string) => num(v) > 0 || (num(v) === 0 && isFreeItem(it, services));
  const patchLine = (k: string, x: Partial<PayLineState>) => setLines((l) => ({ ...l, [k]: { ...l[k], ...x } }));
  const chosen = items.map((x) => ({ key: x.id, item: x })).filter((c) => lines[c.key]?.on);
  const total = chosen.reduce((n, c) => n + (num(lines[c.key].amount) > 0 ? num(lines[c.key].amount) : 0), 0);
  const dc = useChargeDiscount(total);
  const disc = dc.result;
  const discBad = !!disc.err || (disc.t !== "" && !(disc.total > 0));
  const dayOk = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= todayISO() && day >= "2020-01-01";
  const valid = chosen.length > 0 && chosen.every((c) => amountOk(c.item, lines[c.key].amount)) && !discBad && dayOk;
  function save() {
    if (!valid) return setTried(true);
    const appt = appts.find((a) => String(a.id) === apptId);
    // Todo cobro va enlazado a un tratamiento del plan del paciente.
    const payLines = chosen.map((c) => ({ concept: c.item.name, amount: num(lines[c.key].amount), itemId: c.item.id }));
    const dl = discountLines(payLines, disc.t ? disc : undefined);
    addPayments(dl.map((d) => ({ concept: d.concept, amount: d.amount, ...(d.line.itemId ? { itemId: d.line.itemId } : {}) })), { patient: p.name, method, date: appt ? apptWhenShort(appt) : todayISO(), patientId: p.id, ...(appt ? { apptId: appt.id } : {}), ...(day !== todayISO() ? { at: atOnDay(new Date().toISOString(), day) } : {}) });
    plansStore.update((all) => {
      let plan = all[p.id];
      if (!plan) return all;
      for (const d of dl) if (d.line.itemId) plan = payItem(plan, d.line.itemId, d.amount);
      plan = discountItems(plan, dl.filter((d) => d.line.itemId).map((d) => ({ id: d.line.itemId as string, amt: d.share })));
      return { ...all, [p.id]: plan };
    });
    commitDiscount(disc.t ? disc : undefined);
    onSaved();
    onClose();
    toast(`Pago registrado · ${money(disc.t ? disc.total : total)}${disc.t ? ` · descuento ${disc.label}` : ""}${payLines.length > 1 ? ` · ${payLines.length} tratamientos en un comprobante` : ` · ${payLines[0].concept}`}${appt ? ` · ${apptCode(appt.id)}` : ""}`);
  }
  const check = (k: string, label: React.ReactNode, hint?: string) => (
    <div key={k} style={{ display: "flex", flexDirection: "column", gap: 6, padding: 10, borderRadius: 12, boxShadow: `inset 0 0 0 ${lines[k].on ? 1.5 : 1}px ${lines[k].on ? "var(--brand-200)" : "var(--line)"}` }}>
      <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer", fontWeight: 600, fontSize: 14 }}>
        <input type="checkbox" checked={lines[k].on} onChange={(e) => patchLine(k, { on: e.target.checked })} style={{ width: 20, height: 20 }} />
        <span style={{ flex: 1 }}>{label}{hint && <span style={{ display: "block", fontWeight: 400, fontSize: 12, color: "var(--ink-500)" }}>{hint}</span>}</span>
      </label>
      {lines[k].on && (
        <>
          <input aria-label={`Monto de ${items.find((x) => x.id === k)?.name}`} value={lines[k].amount} inputMode="decimal" className="tnum" onChange={(e) => patchLine(k, { amount: e.target.value })} placeholder="Monto (S/)" style={{ ...fieldStyle, height: 44, fontSize: 16, fontWeight: 700, border: border(amountOk(items.find((x) => x.id === k), lines[k].amount), tried) }} />
          {(() => { const it = items.find((x) => x.id === k); return it && itemBalance(it) > 0 ? <button type="button" aria-label={`Cancelar el saldo total de ${it.name}`} onClick={() => patchLine(k, { amount: String(itemBalance(it)) })} style={{ cursor: "pointer", border: 0, background: "transparent", padding: "4px 0", fontFamily: "inherit", fontSize: 13, fontWeight: 700, color: "var(--brand-700)", textDecoration: "underline", textAlign: "left" }}>Cancelar saldo total · {money(itemBalance(it))}</button> : null; })()}
        </>
      )}
    </div>
  );
  return (
    <Frame title="Registrar pago" onClose={onClose} sheet={sheet}>
      <label style={labelStyle}>Cita (un comprobante por cita)
        <select value={apptId} onChange={(e) => setApptId(e.target.value)} style={{ ...fieldStyle, height: 46, fontSize: 15 }}>
          <option value="">Sin cita (comprobante propio)</option>
          {appts.map((a) => <option key={a.id} value={a.id}>{apptCode(a.id)} · {apptWhenShort(a)} · {a.s}</option>)}
        </select>
      </label>
      <div style={{ ...labelStyle, display: "flex", flexDirection: "column", gap: 8 }}>
        Tratamientos que se pagan ahora
        {items.map((x) => check(x.id, x.name, `saldo ${money(itemBalance(x))} · ${initialDue(x) > 0 ? `pago inicial ${money(initialDue(x))} pendiente` : `sesión ${money(sessionPrice(x))}`}`))}
        {items.length === 0 && <div role="alert" style={{ padding: 12, borderRadius: 12, background: "var(--warning-bg)", color: "var(--warning-fg)", fontSize: 13, fontWeight: 600, lineHeight: 1.5 }}>Este paciente aún no tiene tratamientos. Todo pago debe ir enlazado a un tratamiento: agrégalo primero en «Plan de tratamiento».</div>}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {PAY_METHODS.map((m) => <button key={m} type="button" aria-pressed={m === method} onClick={() => setMethod(m)} style={chipStyle(m === method, { padding: "11px 14px" })}>{m}</button>)}
      </div>
      <label style={labelStyle}>Fecha del cobro (si es un pago retroactivo, elige el día en que se recibió)
        <input type="date" aria-label="Fecha del cobro" value={day} max={todayISO()} onChange={(e) => setDay(e.target.value || todayISO())} style={{ ...fieldStyle, height: 46, fontSize: 15, border: border(dayOk, tried) }} />
      </label>
      <DiscountSection dc={dc} base={total} />
      {tried && discBad && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{disc.err || "El descuento cubre todo el monto: el cobro debe ser mayor a S/ 0."}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 15 }}><span>Total a cobrar{disc.t !== "" && !disc.err ? " · con descuento" : ""}</span><b className="tnum" style={{ fontSize: 20 }}>{money(disc.t !== "" && !disc.err ? disc.total : total)}</b></div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <button type="button" onClick={onClose} style={btnOutline}>Cancelar</button>
        <button type="button" onClick={save} style={btnPrimary()}>Registrar pago</button>
      </div>
    </Frame>
  );
}
