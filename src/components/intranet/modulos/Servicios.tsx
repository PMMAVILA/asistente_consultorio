"use client";
import { useState } from "react";
import { SERVICE_VIS, type Service, type ServiceVis, mediaStore, visFlags, visOf, nextServiceCode, parsePrice, resolveMedia, serviceSessions, sessionValue, useMedia } from "@/lib/media";
import { toast } from "@/lib/toast";
import { BulkServices } from "./BulkServices";
import { Actions, ChipField, E, ListField, ModuleLayout, N, type Row, SheetSub, TextField } from "./kit";
import type { FreeCode } from "@/lib/sunat/types";
import { FREE_LABEL, FREE_ORDER } from "@/lib/sunat/free-labels";

const COST = ["Con precio", "Sin costo (entrega gratuita)"] as const;
import { money0 } from "@/lib/mod";

type Sel = null | { mode: "new" } | { mode: "bulk" } | { id: number };
const FILTERS = ["Todos", "Activos", "Inactivos", "En el sitio", "Solo reserva", "Solo uso interno"];

const barBtn: React.CSSProperties = { cursor: "pointer", border: 0, borderRadius: 10, padding: "8px 12px", minHeight: 38, fontWeight: 700, fontSize: 13, background: "var(--surface)", color: "var(--ink-900)", boxShadow: "inset 0 0 0 1px var(--line)", fontFamily: "inherit" };

function saveServices(list: Service[]) {
  mediaStore.update((m) => ({ ...m, services: list }));
}

export function Servicios() {
  const media = useMedia();
  const list = media.services;
  const [chip, setChip] = useState(0);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const isOn = (s: Service) => s.on !== false;

  const rows: Row[] = list
    .filter((s) => !chip || (chip === 1 ? isOn(s) : chip === 2 ? !isOn(s) : chip === 3 ? isOn(s) && visOf(s) === SERVICE_VIS[0] : chip === 4 ? isOn(s) && visOf(s) === SERVICE_VIS[1] : isOn(s) && visOf(s) === SERVICE_VIS[2]))
    .filter((s) => !q.trim() || `${s.name} ${s.code ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .map((s) => ({ id: String(s.id), t: s.name, sub: `${s.code ? s.code + " · " : ""}${s.dur ?? 30} min · ${serviceSessions(s)} ${serviceSessions(s) === 1 ? "sesión" : "sesiones"}${s.initial ? ` · inicial ${money0(s.initial)}` : ""}${isOn(s) ? (visOf(s) === SERVICE_VIS[2] ? " · solo uso interno" : visOf(s) === SERVICE_VIS[1] ? " · solo en la reserva" : " · en el sitio y la reserva") : " · inactivo"}`, badge: s.free ? "Sin costo" : parsePrice(s.price) > 0 ? money0(parsePrice(s.price)) : "Sin precio", tone: isOn(s) ? N : E }));
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const apply = (patch: Partial<Service>, msg: string) => {
    const prev = list;
    saveServices(list.map((s) => (picked.has(String(s.id)) ? { ...s, ...patch } : s)));
    toast(`${picked.size} servicios: ${msg}`, () => saveServices(prev));
    setPicked(new Set());
  };
  const bar = picking && (
    <div role="toolbar" aria-label="Acciones en bloque" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: "10px 12px", borderRadius: 14, background: "var(--brand-50)" }}>
      <b className="tnum" style={{ fontSize: 14 }}>{picked.size} seleccionados</b>
      <button type="button" style={barBtn} onClick={() => setPicked(new Set(rows.map((r) => r.id)))}>Seleccionar los {rows.length} de la lista</button>
      <button type="button" style={barBtn} onClick={() => setPicked(new Set())}>Limpiar</button>
      <span style={{ flex: 1 }} />
      {picked.size > 0 && (
        <>
          <button type="button" style={barBtn} onClick={() => apply({ web: true, book: undefined }, "se muestran en el sitio y la reserva web")}>Mostrar en el sitio</button>
          <button type="button" style={barBtn} onClick={() => apply({ web: false, book: true }, "solo en la reserva web")}>Solo en la reserva</button>
          <button type="button" style={barBtn} onClick={() => apply({ web: false, book: undefined }, "solo uso interno")}>Solo uso interno</button>
          <button type="button" style={barBtn} onClick={() => apply({ on: true }, "activados")}>Activar</button>
          <button type="button" style={barBtn} onClick={() => apply({ on: false }, "desactivados")}>Desactivar</button>
        </>
      )}
    </div>
  );
  const active = list.filter(isOn);
  const priced = active.filter((s) => parsePrice(s.price) > 0);
  const avg = priced.length ? Math.round(priced.reduce((a, s) => a + parsePrice(s.price), 0) / priced.length) : 0;
  const cur = sel && "id" in sel ? list.find((s) => s.id === sel.id) : undefined;

  return (
    <ModuleLayout title="Servicios" sub={`${list.length} servicios · catálogo del sitio, la reserva y la agenda`} kpis={[{ l: "Activos", v: String(active.length) }, { l: "Precio promedio", v: money0(avg) }]}
      chips={FILTERS} chip={chip} onChip={setChip} query={q} onQuery={setQ} cta="Nuevo servicio" onCta={() => setSel({ mode: "new" })} extra={[{ label: "Seleccionar", icon: "check", pressed: picking, onClick: () => { setPicking(!picking); setPicked(new Set()); } }, { label: "Carga masiva", icon: "upload", onClick: () => setSel({ mode: "bulk" }) }]} select={{ on: picking, selected: picked, toggle: togglePick }} toolbar={bar} rows={rows}
      onOpen={(id) => setSel({ id: Number(id) })} onClose={() => setSel(null)}
      panelTitle={sel && "mode" in sel ? (sel.mode === "bulk" ? "Carga masiva de tratamientos" : "Nuevo servicio") : (cur?.name ?? "")}
      panel={sel && "mode" in sel ? (sel.mode === "bulk" ? <BulkServices onDone={() => setSel(null)} /> : <ServForm key="new" onDone={() => setSel(null)} />) : cur ? <ServForm key={cur.id} rec={cur} onDone={() => setSel(null)} /> : null} />
  );
}

function ServForm({ rec, onDone }: { rec?: Service; onDone: () => void }) {
  const [f, setF] = useState({ code: rec?.code ?? nextServiceCode(resolveMedia(mediaStore.get()).services), name: rec?.name ?? "", desc: rec?.desc ?? "", dur: String(rec?.dur ?? 30), price: rec?.price ?? "", sessions: String(rec?.sessions ?? 1), initial: rec?.initial ? String(rec.initial) : "", on: rec ? (rec.on !== false ? "Activo" : "Inactivo") : "Activo", web: (rec ? visOf(rec) : SERVICE_VIS[0]) as ServiceVis, consent: rec?.consent ? "Exigir" : "No exigir", cost: (rec?.free ? COST[1] : COST[0]) as (typeof COST)[number], freeRef: rec?.freeRef ? String(rec.freeRef) : "", freeCode: rec?.freeCode ?? ("16" as FreeCode) });
  const free = f.cost === COST[1];
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  function save() {
    if (!f.name.trim()) return toast("Indica el nombre");
    const list = resolveMedia(mediaStore.get()).services;
    const ini = free ? 0 : parseFloat(f.initial);
    if (ini > 0 && !(ini < parsePrice(f.price))) return toast("El pago inicial debe ser menor al precio total");
    const ref = parseFloat(f.freeRef.replace(",", "."));
    if (free && f.freeRef.trim() && !(ref > 0)) return toast("El valor de mercado debe ser mayor a S/ 0");
    const code = f.code.trim().toUpperCase();
    if (!code) return toast("Indica el código");
    if (list.some((s) => s.id !== rec?.id && s.code?.toUpperCase() === code)) return toast(`El código ${code} ya lo usa otro servicio`);
    const item: Service = { id: rec?.id ?? Math.max(0, ...list.map((s) => s.id)) + 1, code, name: f.name.trim(), desc: f.desc.trim(), price: free ? "0" : f.price.trim(), sessions: Math.max(1, Math.round(Number(f.sessions)) || 1), ...(ini > 0 ? { initial: ini } : {}), dur: Math.max(15, Number(f.dur) || 30), on: f.on === "Activo", ...(f.consent === "Exigir" ? { consent: true } : {}), ...visFlags(f.web), ...(free ? { free: true, freeCode: f.freeCode, ...(ref > 0 ? { freeRef: Math.round(ref * 100) / 100 } : {}) } : {}) };
    saveServices(rec ? list.map((s) => (s.id === rec.id ? item : s)) : [...list, item]);
    toast(rec ? "Servicio actualizado" : "Servicio creado");
    onDone();
  }
  return (
    <>
      <TextField label="Código (para organizar el catálogo)" value={f.code} onChange={(v) => set({ code: v })} />
      <TextField label="Nombre del servicio" value={f.name} onChange={(v) => set({ name: v })} />
      <TextField label="Descripción (se muestra en el sitio)" value={f.desc} onChange={(v) => set({ desc: v })} />
      <TextField label="Duración (min)" value={f.dur} num onChange={(v) => set({ dur: v })} />
      <ChipField label="Costo (solo «Sin costo» permite planes, cobros y boletas a S/ 0)" value={f.cost} options={COST} onChange={(cost) => set({ cost })} />
      {free ? (
        <>
          <SheetSub sub="Entrega gratuita (canastas, bonos a colaboradores): el plan y el cobro van a S/ 0 y la boleta sale como transferencia gratuita." />
          <TextField label="Valor de mercado (S/, con IGV si es gravado · se propone en la boleta)" value={f.freeRef} num onChange={(v) => set({ freeRef: v })} />
          <ListField label="Motivo SUNAT de la entrega gratuita" value={[f.freeCode]} onChange={(v) => v[0] && set({ freeCode: v[0] as FreeCode })} items={FREE_ORDER.map((c) => ({ v: c, t: FREE_LABEL[c] }))} />
        </>
      ) : (
        <TextField label="Precio total del tratamiento (S/, vacío = no mostrar)" value={f.price} num onChange={(v) => set({ price: v })} />
      )}
      <TextField label="Número de sesiones del tratamiento" value={f.sessions} num onChange={(v) => set({ sessions: v })} />
      {!free && <TextField label="Pago inicial (S/, opcional · ej. ortodoncia)" value={f.initial} num onChange={(v) => set({ initial: v })} />}
      {!free && parsePrice(f.price) > 0 && <div className="tnum" style={{ fontSize: 13, color: "var(--ink-500)" }}>{parseFloat(f.initial) > 0 ? `Pago inicial ${money0(parseFloat(f.initial))} + ` : ""}cada sesión: {money0(sessionValue({ price: f.price, sessions: Number(f.sessions), initial: parseFloat(f.initial) || 0 }))} ({parseFloat(f.initial) > 0 ? `(${f.price} − ${f.initial})` : f.price} ÷ {Math.max(1, Math.round(Number(f.sessions)) || 1)})</div>}
      <ChipField label="Visibilidad para el paciente (el landing admite pocos servicios; la reserva, todos)" value={f.web} options={SERVICE_VIS} onChange={(web) => set({ web })} />
      <ChipField label="Consentimiento firmado antes de iniciar la atención (se guarda en Archivos del paciente)" value={f.consent as "Exigir" | "No exigir"} options={["No exigir", "Exigir"] as const} onChange={(consent) => set({ consent })} />
      <ChipField label="Estado" value={f.on as "Activo" | "Inactivo"} options={["Activo", "Inactivo"] as const} onChange={(on) => set({ on })} />
      <Actions items={[
        { t: rec ? "Guardar cambios" : "Guardar servicio", run: save, kind: "p", icon: "save" },
        ...(rec ? [{ t: "Eliminar servicio", run: () => { const prev = resolveMedia(mediaStore.get()).services; saveServices(prev.filter((s) => s.id !== rec.id)); toast("Servicio eliminado", () => saveServices(prev)); onDone(); }, kind: "x" as const, icon: "trash-2" as const }] : []),
      ]} />
    </>
  );
}
