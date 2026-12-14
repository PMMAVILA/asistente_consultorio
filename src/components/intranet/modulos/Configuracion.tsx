"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { isRemote } from "@/lib/backend/config";
import { createStaffCode, inviteStaff } from "@/lib/backend/auth";
import ServerSheet from "./ServerSheet";
import MfaSheet from "./MfaSheet";
import { CertSheet, EmisorSheet, ListaSheet, SolSheet, facturacionRows } from "./FacturacionSunat";
import { type ConfigStatus, fetchConfigStatus } from "@/lib/sunat/client";
import { fetchServers, overallLevel, presence, type ServerRow } from "@/lib/backend/server-status";
import { type StorageStatus, AVG_PHOTO, fetchStorageStatus, fmtBytes, meters, overall } from "@/lib/backend/storage-status";
import { type RestoreMode, type RestoreResult, TABLE_LABEL, isEncryptedBackup, parseBackupText, runRestore, saveSafetyCopy } from "@/lib/backend/restore";
import { type BackupData, type BackupRun, countsText, downloadBackup, downloadExcel, fetchRuns, lastBackup, runsStatus } from "@/lib/backend/backup";
import { type PushState, disablePush, enablePush, usePushState } from "@/lib/backend/push";
import { type BrandConfig, brandStore, useBrand } from "@/lib/brand";
import { hm } from "@/lib/agenda";
import { agendaStore } from "@/lib/agenda-store";
import { WEEKDAYS_LONG, labelLong, todayISO } from "@/lib/dates";
import { type Schedule, dayWindow, scheduleOf } from "@/lib/schedule";
import { nextAgenda } from "@/lib/doctors";
import { CONTABLE_MODULES } from "@/lib/readonly";
import { normalizeRoles, principalRole, rolesLabel, rolesOf } from "@/lib/roles";
import { type DiscountCamp, type DiscountCode, type Role, type Sede, type StaffUser, modStore, money0, saveMod, seedMod, uid, useMod } from "@/lib/mod";
import { enqueue } from "@/lib/outbox";
import { type PermRow, canAccess, permsStore } from "@/lib/perms";
import { toast } from "@/lib/toast";
import { Actions, AreaField, ChipField, E, Field, G, ModuleLayout, N, type Row, SheetSub, TextField, W } from "./kit";
import { LinkBtn } from "./Planes";

const BASE_TABS = ["Marca y contacto", "Usuarios", "Sedes", "Notificaciones", "Descuentos", "Roles y permisos", "Horario"];
const BASE_CTA = ["Logo y colores", "Invitar usuario", "Nueva sede", "Restablecer", "Nuevo descuento", "Logo y colores", "Cierre especial"];
const BASE_SUB = ["Datos del consultorio", "Equipo con acceso", "Sedes y horarios", "Avisos automáticos", "Códigos y campañas de descuento", "Qué módulos ve cada rol", "Días y horas de atención"];
// «Respaldo» solo existe con la base de datos conectada.
const TABS = isRemote ? [...BASE_TABS, "Respaldo", "Facturación SUNAT"] : BASE_TABS;
const CTA = isRemote ? [...BASE_CTA, "Descargar respaldo", "Datos del emisor"] : BASE_CTA;
const TAB_SUB = isRemote ? [...BASE_SUB, "Copia de tus datos para guardarla", "Boletas y facturas electrónicas (SUNAT)"] : BASE_SUB;
const ROLES: readonly Role[] = ["Administrador", "Doctor", "Asistente", "Contable"];
const BRAND_FIELDS: [keyof BrandConfig, string, boolean?][] = [
  ["name", "Nombre comercial"], ["slogan", "Eslogan"], ["whatsapp", "WhatsApp"], ["phone", "Teléfono"], ["address", "Dirección", true], ["ruc", "RUC (para los registros SUNAT)"], ["razonSocial", "Razón social (para los registros SUNAT)"], ["instagram", "Instagram"],
];
const NOTIF: [keyof ReturnType<typeof seedMod>["notif"], string, string][] = [
  ["wa24", "WhatsApp 24 h antes", "Recordatorio de cita"], ["wa2", "WhatsApp 2 h antes", "Recordatorio el mismo día"], ["mail", "Correo de confirmación", "Al reservar"], ["resumen", "Resumen diario al doctor", "Cada mañana 7:00"],
];

type Sel = null | { mode: "new" } | { id: string };

export function Configuracion() {
  const router = useRouter();
  const { data: d } = useMod();
  const brand = useBrand();
  const [tab, setTab] = useState(0);
  const [push, refreshPush] = usePushState();
  const [runs, setRuns] = useState<BackupRun[] | null>(null);
  useEffect(() => { if (isRemote && tab === 7) void fetchRuns().then(setRuns).catch(() => setRuns([])); }, [tab]);
  const [srv, setSrv] = useState<ServerRow[] | null>(null);
  useEffect(() => { if (isRemote && tab === 7) void fetchServers().then(setSrv).catch(() => setSrv(null)); }, [tab]);
  const [stor, setStor] = useState<StorageStatus | null>(null);
  useEffect(() => { if (isRemote && tab === 7) void fetchStorageStatus().then(setStor).catch(() => setStor(null)); }, [tab]);
  const [fx, setFx] = useState<ConfigStatus | null>(null);
  const loadFx = () => void fetchConfigStatus().then(setFx).catch(() => setFx(null));
  useEffect(() => { if (isRemote && tab === 8) loadFx(); }, [tab]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Sel>(null);
  const switchTab = (i: number) => { setTab(i); setSel(null); setQ(""); };

  const sch = scheduleOf(brand.schedule);
  const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  const rows: Row[] = (() => {
    if (tab === 8) return facturacionRows(fx);
    if (tab === 7) {
      const last = lastBackup();
      const when = last ? `Último en este equipo: ${new Date(last).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" })}` : "Aún no descargas un respaldo en este equipo";
      return [
        { id: "bk:full", t: "Respaldo completo", sub: `${when} · para restaurar todo`, badge: "JSON", tone: G },
        { id: "bk:xlsx", t: "Libro de Excel", sub: "Historia clínica, planes, odontograma, citas, cobros y más para consultar", badge: "Excel", tone: N },
        (() => { const ov = stor ? overall(stor) : null; const worst = stor ? Math.max(...meters(stor).map((m) => m.pct)) : 0; return { id: "bk:storage", t: "Estado del almacenamiento", sub: ov ? ov.text : "Cuánto espacio usan los documentos de pacientes, los medios del sitio y la base de datos", badge: stor ? `${Math.round(worst)} %` : "Espacio", tone: ov?.level === "bad" ? E : ov?.level === "warn" ? W : ov ? G : N }; })(),
        (() => {
          const first = srv?.[0]; const lvl = first ? overallLevel(first) : "none"; const pr = first ? presence(first.last_seen) : null;
          return { id: "bk:server", t: "Servidor físico (laptop)", sub: !srv ? "Comprobando…" : !first ? "Aún no hay un servidor conectado: pulsa para conectarlo" : `${first.name} · ${pr!.text}`, badge: !first ? "Sin conectar" : lvl === "ok" ? "Todo bien" : lvl === "warn" ? "Revisar" : lvl === "bad" ? "Atención" : pr!.badge, tone: lvl === "bad" ? E : lvl === "warn" ? W : lvl === "ok" ? G : N };
        })(),
        { id: "bk:restore", t: "Restaurar desde un respaldo", sub: "Recupera lo que falte a partir de un archivo de respaldo (nunca borra datos)", badge: "Restaurar", tone: N },
        (() => { const st = runsStatus(runs ?? []); return { id: "bk:auto", t: "Copia automática diaria", sub: runs === null ? "Comprobando…" : st.sub, badge: st.badge, tone: st.tone === "ok" ? G : st.tone === "bad" ? E : N }; })(),
      ];
    }
    if (tab === 6) return [
      ...DAY_ORDER.map((i) => ({ id: `d:${i}`, t: cap(WEEKDAYS_LONG[i]), sub: sch.days[i].open ? `${hm(sch.days[i].from)}–${hm(sch.days[i].to)}` : "Día de descanso: no se crean citas", badge: sch.days[i].open ? "Abierto" : "Descanso", tone: sch.days[i].open ? G : N })),
      ...sch.closures.slice().sort((a, b) => a.date.localeCompare(b.date)).map((c) => ({ id: `c:${c.id}`, t: c.label || "Cierre especial", sub: labelLong(c.date), badge: "Cierre", tone: E })),
    ];
    if (tab === 0) return [
      ...BRAND_FIELDS.map(([k, l]) => ({ id: `b:${k}`, t: l, sub: String(brand[k] || "Sin completar"), badge: "Editar", tone: N })),
      { id: "lk:marca", t: "Logo, colores y fotos", sub: "Color primario, logo claro y oscuro, hero, equipo y galería", badge: "Abrir", tone: G },
      { id: "lk:roles", t: "Roles y permisos", sub: "Quién puede ver Finanzas, Inventario y más", badge: "Abrir", tone: G },
    ];
    if (tab === 1) return d.users.map((u) => ({ id: u.id, t: u.nom || u.mail, sub: `${rolesLabel(u)}${u.cmp ? ` · CMP ${u.cmp}` : ""}${u.dni ? ` · DNI ${u.dni}` : ""}${u.tel ? ` · ${u.tel}` : ""} · ${u.mail}`, badge: u.on ? "Activo" : "Suspendido", tone: u.on ? G : E }));
    if (tab === 2) return d.sedes.map((z) => ({ id: z.id, t: z.n, sub: `${z.dir} · ${z.h}`, badge: "Editar", tone: N }));
    if (tab === 5) return [
      ...ROLES.map((r) => ({ id: `role:${r}`, t: `Perfil ${r}`, sub: "Define a qué módulos tiene acceso", badge: "Editar", tone: N })),
      ...d.users.map((u) => ({ id: `usr:${u.id}`, t: `${u.nom || u.mail}`, sub: `Perfiles: ${rolesLabel(u)}`, badge: rolesOf(u).length > 1 ? `${rolesOf(u).length} perfiles` : "Asignar", tone: rolesOf(u).length > 1 ? G : N })),
    ];
    if (tab === 4) return [
      ...d.desc.codes.map((c) => ({ id: c.id, t: c.code, sub: `${c.type === "%" ? `${c.val}%` : money0(c.val)} · usado ${c.used || 0}${c.max ? ` de ${c.max}` : " veces"}`, badge: c.on ? "Activo" : "Inactivo", tone: c.on ? G : N })),
      ...d.desc.camps.map((c) => ({ id: c.id, t: c.n, sub: `${c.type === "%" ? `${c.val}%` : money0(c.val)} · ${c.ap}${c.from ? ` · ${c.from} → ${c.to}` : ""}`, badge: c.on ? "Activa" : "Inactiva", tone: c.on ? G : N })),
    ];
    return [
      ...NOTIF.map(([k, t, s]) => ({ id: `n:${k}`, t, sub: s, badge: d.notif[k] ? "Activa" : "Apagada", tone: d.notif[k] ? G : N })),
      ...(isRemote ? [{ id: "mfa:me", t: "Doble factor de tu cuenta", sub: "Pide un código de 6 dígitos del celular, además de la contraseña, al iniciar sesión", badge: "Configurar", tone: N }] : []),
      ...(isRemote ? [{ id: "push:device", t: "Avisos en este dispositivo", sub: "Te avisa en el celular o la computadora cuando entra una reserva web", badge: push === "activo" ? "Activos" : push === "bloqueado" ? "Bloqueados" : "Apagados", tone: push === "activo" ? G : push === "bloqueado" ? E : N }] : []),
    ];
  })().filter((r) => !q.trim() || `${r.t} ${r.sub}`.toLowerCase().includes(q.trim().toLowerCase()));

  const onCta = () => {
    if (tab === 8) return setSel({ id: "fx:emisor" });
    if (tab === 7) return setSel({ id: "bk:full" });
    if (tab === 0 || tab === 5) return router.push("/intranet/marca");
    if (tab === 6) return setSel({ mode: "new" });
    if (tab === 3) {
      const prev = modStore.get();
      saveMod({ ...prev, notif: seedMod().notif }, "Notificaciones restablecidas", prev);
      return;
    }
    setSel({ mode: "new" });
  };

  const id = sel && "id" in sel ? sel.id : "";
  let panel: React.ReactNode = null, title = "";
  if (sel) {
    if (tab === 8 && fx) {
      const done = () => { setSel(null); loadFx(); };
      if (id === "fx:sol") { title = "Usuario y clave SOL"; panel = <SolSheet key={id} s={fx} onDone={done} />; }
      else if (id === "fx:lista") { title = "Comprobantes emitidos"; panel = <ListaSheet key={id} s={fx} />; }
      else if (id === "fx:cert") { title = "Certificado digital"; panel = <CertSheet key={id} s={fx} onDone={done} />; }
      else { title = "Datos del emisor"; panel = <EmisorSheet key={id} s={fx} onDone={done} />; }
    }
    else if (tab === 7 && id === "bk:server") { title = "Servidor físico (laptop)"; panel = <ServerSheet />; }
    else if (tab === 7 && id === "bk:storage") { title = "Estado del almacenamiento"; panel = <StorageSheet />; }
    else if (tab === 7 && id === "bk:restore") { title = "Restaurar desde un respaldo"; panel = <RestoreSheet />; }
    else if (tab === 7 && id === "bk:auto") { title = "Copia automática diaria"; panel = <AutoBackupSheet runs={runs ?? []} />; }
    else if (tab === 7) { title = id === "bk:xlsx" ? "Libro de Excel" : "Respaldo completo"; panel = <BackupSheet key={id} kind={id === "bk:xlsx" ? "xlsx" : "full"} />; }
    else if (tab === 1) { title = "mode" in sel ? "Invitar usuario" : (d.users.find((u) => u.id === id)?.nom ?? ""); panel = <UserForm key={id || "new"} rec={d.users.find((u) => u.id === id)} onDone={() => setSel(null)} />; }
    else if (tab === 2) { title = "mode" in sel ? "Nueva sede" : (d.sedes.find((z) => z.id === id)?.n ?? ""); panel = <SedeForm key={id || "new"} rec={d.sedes.find((z) => z.id === id)} onDone={() => setSel(null)} />; }
    else if (tab === 4) { const c = d.desc.codes.find((x) => x.id === id), g = d.desc.camps.find((x) => x.id === id); title = "mode" in sel ? "Nuevo descuento" : (c?.code ?? g?.n ?? ""); panel = <DiscountForm key={id || "new"} code={c} camp={g} onDone={() => setSel(null)} />; }
    else if (tab === 3 && id === "mfa:me") { title = "Doble factor (código del celular)"; panel = <MfaSheet />; }
    else if (tab === 3 && id === "push:device") { title = "Avisos en este dispositivo"; panel = <PushSheet state={push} onChange={refreshPush} />; }
    else if (tab === 3) { const k = id.slice(2) as keyof typeof d.notif; const n = NOTIF.find((x) => x[0] === k); if (n) { title = n[1]; panel = <NotifSheet n={n} on={d.notif[k]} onDone={() => setSel(null)} />; } }
    else if (tab === 5 && id.startsWith("usr:")) { const u = d.users.find((x) => `usr:${x.id}` === id); if (u) { title = `Perfiles de ${u.nom || u.mail}`; panel = <ProfilesSheet key={u.id} rec={u} onDone={() => setSel(null)} />; } }
    else if (tab === 5) { title = "Roles y permisos"; panel = <RolesSheet initial={id.slice(5) as Role} />; }
    else if (tab === 6) {
      if ("mode" in sel) { title = "Cierre especial"; panel = <ClosureForm onDone={() => setSel(null)} />; }
      else if (id.startsWith("d:")) { const i = Number(id.slice(2)); title = cap(WEEKDAYS_LONG[i]); panel = <DayForm key={id} day={i} onDone={() => setSel(null)} />; }
      else { const c = sch.closures.find((x) => `c:${x.id}` === id); if (c) { title = c.label || "Cierre especial"; panel = <ClosureForm key={id} rec={c} onDone={() => setSel(null)} />; } }
    }
    else if (tab === 0) {
      if (id.startsWith("lk:")) { title = id === "lk:marca" ? "Logo, colores y fotos" : "Roles y permisos"; panel = id === "lk:marca" ? <><SheetSub sub="Color primario, logo claro y oscuro, foto principal, equipo, instalaciones y casos." badge="Configuración de marca" /><LinkBtn href="/intranet/marca" icon="palette">Configuración de marca</LinkBtn><LinkBtn href="/intranet/medios" icon="image-up">Medios del sitio (fotos y listas)</LinkBtn></> : <RolesSheet initial="Doctor" />; }
      else { const f = BRAND_FIELDS.find((x) => `b:${x[0]}` === id); if (f) { title = f[1]; panel = <BrandFieldForm key={id} k={f[0]} label={f[1]} area={f[2]} onDone={() => setSel(null)} />; } }
    }
  }

  return (
    <ModuleLayout title="Configuración" sub={`${brand.name} · ${TAB_SUB[tab]}`} kpis={[{ l: "Usuarios activos", v: String(d.users.filter((u) => u.on).length) }, { l: "Sedes", v: String(d.sedes.length) }]}
      chips={TABS} chip={tab} onChip={switchTab} query={q} onQuery={setQ} cta={CTA[tab]} onCta={onCta} rows={rows} onOpen={(i) => setSel({ id: i })} onClose={() => setSel(null)} panelTitle={title} panel={panel} />
  );
}

function BrandFieldForm({ k, label, area, onDone }: { k: keyof BrandConfig; label: string; area?: boolean; onDone: () => void }) {
  const brand = useBrand();
  const [v, setV] = useState(String(brand[k] ?? ""));
  return (
    <>
      {area ? <AreaField label={label} value={v} onChange={setV} /> : <TextField label={label} value={v} onChange={setV} />}
      <Actions items={[
        { t: "Guardar", kind: "p", icon: "save", run: () => { if (!v.trim()) return toast("No puede quedar vacío"); brandStore.update((b) => ({ ...b, [k]: v.trim() })); toast("Marca actualizada"); onDone(); } },
      ]} />
      <LinkBtn href="/intranet/marca" icon="palette">Editar logo, colores y fotos</LinkBtn>
    </>
  );
}

const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

function UserForm({ rec, onDone }: { rec?: StaffUser; onDone: () => void }) {
  const { data: d } = useMod();
  const brand = useBrand();
  const [code, setCode] = useState("");
  const [f, setF] = useState({ nom: rec?.nom ?? "", dni: rec?.dni ?? "", roles: (rec ? rolesOf(rec) : ["Asistente"]) as Role[], cmp: rec?.cmp ?? "", titulo: rec?.titulo ?? "", mail: rec?.mail ?? "", tel: rec?.tel ?? "", on: rec ? (rec.on ? "Activo" : "Suspendido") : "Activo" });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const isDoc = f.roles.includes("Doctor");
  const o = { ...f, rol: principalRole(f.roles), nom: f.nom.trim(), dni: f.dni.trim(), mail: f.mail.trim(), tel: f.tel.trim(), cmp: isDoc ? f.cmp.trim() : "" };
  const err = !o.nom ? "Indica el nombre completo" : !/^\d{8}$/.test(o.dni) ? "El DNI debe tener 8 dígitos" : d.users.some((u) => u.id !== rec?.id && u.dni === o.dni) ? "Ya existe un usuario con ese DNI"
      : !f.roles.length ? "Elige al menos un perfil" : isDoc && !f.titulo ? "Elige el tratamiento: Dr. o Dra." : isDoc && !/^\d{4,6}$/.test(o.cmp) ? "Indica el N.º de colegiatura (4 a 6 dígitos)" : !isEmail(o.mail) ? "Correo no válido" : d.users.some((u) => u.id !== rec?.id && u.mail === o.mail) ? "Ese correo ya está registrado"
    : !/^9\d{8}$/.test(o.tel) ? "El celular debe tener 9 dígitos y empezar con 9" : "";
  const admins = d.users.filter((u) => u.rol === "Administrador" && u.on).length;
  const commit = (users: StaffUser[], msg: string) => { const prev = modStore.get(); saveMod({ ...prev, users }, msg, prev); onDone(); };
  function save() {
    if (err) return toast(err);
    if (rec && rec.rol === "Administrador" && principalRole(f.roles) !== "Administrador" && admins <= 1) return toast("Debe quedar al menos un administrador");
    // Número de agenda del doctor: lo asigna el servidor en modo remoto; en demo se toma el siguiente libre.
    const agenda = rec?.agenda ?? (isDoc && !isRemote ? nextAgenda(d.users) : undefined);
    const item: StaffUser = { id: rec?.id ?? uid(), nom: o.nom, dni: o.dni, cmp: o.cmp, mail: o.mail, tel: o.tel, rol: o.rol, ...(f.roles.length > 1 ? { roles: normalizeRoles(f.roles) } : {}), on: f.on === "Activo", ...(isDoc && f.titulo ? { titulo: f.titulo } : {}), ...(agenda ? { agenda } : {}) };
    if (rec && isDoc && !agenda && !isRemote) item.agenda = nextAgenda(d.users);
    if (rec) commit(d.users.map((u) => (u.id === rec.id ? item : u)), "Usuario actualizado");
    else if (isRemote) { commit([item, ...d.users], `Usuario registrado · enviando invitación a ${o.mail}…`); void invite(o.mail); }
    else { enqueue({ kind: "invitacion", channel: "correo", patient: o.mail, text: `Invitación al equipo (${normalizeRoles(f.roles).join(" + ")})` }); commit([item, ...d.users], `Usuario registrado · invitación en cola para ${o.mail}`); }
  }
  async function genCode() {
    if (!rec) return;
    const r = await createStaffCode(rec.id);
    if (r.code) setCode(r.code);
    else toast(/ya tiene acceso/i.test(r.error ?? "") ? `${rec.nom} ya tiene acceso` : /suspendido/i.test(r.error ?? "") ? "El usuario está suspendido" : "No se pudo generar el código");
  }
  const codeMsg = code ? `Hola ${rec?.nom.split(" ")[0] ?? ""}, te dimos acceso a la intranet de ${brand.name}. Entra a ${typeof window === "undefined" ? "" : window.location.origin}/intranet/codigo e ingresa tu correo (${rec?.mail}), tu DNI y este código: ${code}. Vale 72 horas.` : "";
  async function invite(mail: string) {
    const r = await inviteStaff(mail);
    toast(r === "ok" ? `Invitación enviada a ${mail}` : r === "linked" ? `${mail} ya tiene acceso` : r === "registered" ? `${mail} ya tiene cuenta: puede entrar con «Ya tengo cuenta» en el registro` : r === "notauth" ? `Supabase no permite enviar a ${mail} con su correo integrado (solo a miembros de la organización). Configura un SMTP propio para invitar a cualquier correo` : r === "limit" ? "Límite de correos alcanzado. Espera unos minutos y usa «Reenviar invitación»" : `No se pudo enviar la invitación a ${mail}. Usa «Reenviar invitación»`);
  }
  return (
    <>
      <TextField label="Nombre completo" value={f.nom} onChange={(v) => set({ nom: v })} />
      <TextField label="DNI" value={f.dni} num onChange={(v) => set({ dni: v })} />
      <Field label="Perfiles"><ProfilesPicker value={f.roles} onChange={(roles) => set({ roles })} /></Field>
      {isDoc && <ChipField label="Tratamiento" value={f.titulo as "Dr." | "Dra."} options={["Dr.", "Dra."] as const} onChange={(titulo) => set({ titulo })} />}
      {isDoc && <TextField label="N.º de colegiatura (CMP)" value={f.cmp} num onChange={(v) => set({ cmp: v })} />}
      <TextField label="Correo" value={f.mail} onChange={(v) => set({ mail: v })} />
      <TextField label="Teléfono celular" value={f.tel} num onChange={(v) => set({ tel: v })} />
      {rec && <ChipField label="Acceso" value={f.on as "Activo" | "Suspendido"} options={["Activo", "Suspendido"] as const} onChange={(on) => set({ on })} />}
      <Actions items={[
        { t: rec ? "Guardar cambios" : "Guardar e invitar", kind: "p", icon: rec ? "save" : "send", run: save },
        ...(rec ? [
          { t: "Reenviar invitación", icon: "send" as const, run: () => { if (isRemote) { void invite(rec.mail); onDone(); return; } enqueue({ kind: "invitacion", channel: "correo", patient: rec.mail, text: "Reenvío de invitación" }); onDone(); toast(`Invitación en cola para ${rec.mail}`); } },
          ...(isRemote ? [{ t: "Generar código de acceso", icon: "key-round" as const, run: () => void genCode() }] : []),
          { t: "Eliminar usuario", kind: "x" as const, icon: "trash-2" as const, run: () => (rec.rol === "Administrador" && admins <= 1 ? toast("Debe quedar al menos un administrador") : commit(d.users.filter((u) => u.id !== rec.id), "Usuario eliminado")) },
        ] : []),
      ]} />
      {code && (
        <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 13, color: "var(--ink-500)" }}>Código de acceso (se muestra una sola vez, vale 72 horas)</div>
          <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: ".15em" }}>{code}</div>
          <Actions items={[
            { t: "Copiar mensaje", icon: "save", run: () => { void navigator.clipboard?.writeText(codeMsg); toast("Mensaje copiado"); } },
            { t: "Enviar por WhatsApp", icon: "send", run: () => window.open(`https://wa.me/51${rec?.tel ?? ""}?text=${encodeURIComponent(codeMsg)}`, "_blank", "noopener") },
          ]} />
        </div>
      )}
    </>
  );
}

function SedeForm({ rec, onDone }: { rec?: Sede; onDone: () => void }) {
  const { data: d } = useMod();
  const [f, setF] = useState({ n: rec?.n ?? "", dir: rec?.dir ?? "", h: rec?.h ?? "Lun–Sáb 9:00–19:00" });
  const commit = (sedes: Sede[], msg: string) => { const prev = modStore.get(); saveMod({ ...prev, sedes }, msg, prev); onDone(); };
  return (
    <>
      <TextField label="Nombre de la sede" value={f.n} onChange={(n) => setF({ ...f, n })} />
      <TextField label="Dirección" value={f.dir} onChange={(dir) => setF({ ...f, dir })} />
      <TextField label="Horario" value={f.h} onChange={(h) => setF({ ...f, h })} />
      <Actions items={[
        { t: rec ? "Guardar cambios" : "Guardar sede", kind: "p", icon: "save", run: () => { if (!f.n.trim()) return toast("Indica el nombre"); const item = { id: rec?.id ?? uid(), n: f.n.trim(), dir: f.dir.trim(), h: f.h }; commit(rec ? d.sedes.map((z) => (z.id === rec.id ? item : z)) : [item, ...d.sedes], rec ? "Sede actualizada" : "Sede agregada"); } },
        ...(rec ? [{ t: "Eliminar sede", kind: "x" as const, icon: "trash-2" as const, run: () => (d.sedes.length <= 1 ? toast("Debe quedar al menos una sede") : commit(d.sedes.filter((z) => z.id !== rec.id), "Sede eliminada")) }] : []),
      ]} />
    </>
  );
}

function DiscountForm({ code, camp, onDone }: { code?: DiscountCode; camp?: DiscountCamp; onDone: () => void }) {
  const { data: d } = useMod();
  const rec = code ?? camp;
  const [isCode, setIsCode] = useState(code ? true : camp ? false : true);
  const [f, setF] = useState({
    code: code?.code ?? "", n: camp?.n ?? "", ap: camp?.ap ?? "Todos los servicios", from: camp?.from ?? "", to: camp?.to ?? "",
    type: (rec?.type ?? "%") as "%" | "S/", val: String(rec?.val ?? ""), max: String(code?.max ?? 0), on: rec ? (rec.on ? "Activo" : "Inactivo") : "Activo",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const commit = (desc: typeof d.desc, msg: string) => { const prev = modStore.get(); saveMod({ ...prev, desc }, msg, prev); onDone(); };
  function save() {
    const v = Number(f.val) || 0;
    if (!(v > 0) || (f.type === "%" && v > 100)) return toast("Indica un valor válido");
    if (isCode) {
      const cd = f.code.trim().toUpperCase();
      if (!cd) return toast("Indica el código");
      if (d.desc.codes.some((x) => x.id !== code?.id && x.code === cd)) return toast("Ese código ya existe");
      const item: DiscountCode = { id: code?.id ?? uid(), code: cd, type: f.type, val: v, max: Number(f.max) || 0, used: code?.used ?? 0, on: f.on === "Activo" };
      commit({ ...d.desc, codes: code ? d.desc.codes.map((x) => (x.id === code.id ? item : x)) : [item, ...d.desc.codes] }, code ? "Descuento actualizado" : `Código ${cd} creado`);
    } else {
      if (!f.n.trim()) return toast("Indica el nombre");
      const item: DiscountCamp = { id: camp?.id ?? uid(), n: f.n.trim(), type: f.type, val: v, ap: f.ap, from: f.from, to: f.to, on: f.on === "Activo" };
      commit({ ...d.desc, camps: camp ? d.desc.camps.map((x) => (x.id === camp.id ? item : x)) : [item, ...d.desc.camps] }, camp ? "Descuento actualizado" : "Campaña creada");
    }
  }
  return (
    <>
      {rec && <SheetSub sub={code ? `Usado ${code.used || 0}${code.max ? ` de ${code.max} usos` : " veces · sin límite"}` : `${camp!.ap} · ${camp!.from || "—"} → ${camp!.to || "—"}`} badge={rec.on ? "Activo" : "Inactivo"} tone={rec.on ? G : N} />}
      {!rec && <ChipField label="Tipo" value={isCode ? "Código promocional" : "Campaña preconfigurada"} options={["Código promocional", "Campaña preconfigurada"] as const} onChange={(v) => setIsCode(v === "Código promocional")} />}
      {isCode ? <TextField label="Código (ej. VERANO15)" value={f.code} onChange={(v) => set({ code: v })} /> : (
        <>
          <TextField label="Nombre de la campaña" value={f.n} onChange={(v) => set({ n: v })} />
          <TextField label="Aplica a" value={f.ap} onChange={(v) => set({ ap: v })} />
          <TextField label="Desde" type="date" value={f.from} onChange={(v) => set({ from: v })} />
          <TextField label="Hasta" type="date" value={f.to} onChange={(v) => set({ to: v })} />
        </>
      )}
      <ChipField label="Descuento en" value={f.type} options={["%", "S/"] as const} onChange={(type) => set({ type })} />
      <TextField label="Valor" value={f.val} num onChange={(v) => set({ val: v })} />
      {isCode && <TextField label="Usos máximos (0 = ilimitado)" value={f.max} num onChange={(v) => set({ max: v })} />}
      {rec && <ChipField label="Estado" value={f.on as "Activo" | "Inactivo"} options={["Activo", "Inactivo"] as const} onChange={(on) => set({ on })} />}
      <Actions items={[
        { t: rec ? "Guardar cambios" : "Crear descuento", kind: "p", icon: rec ? "save" : "tag", run: save },
        ...(rec ? [{ t: "Eliminar", kind: "x" as const, icon: "trash-2" as const, run: () => commit({ ...d.desc, codes: d.desc.codes.filter((x) => x.id !== rec.id), camps: d.desc.camps.filter((x) => x.id !== rec.id) }, "Descuento eliminado") }] : []),
      ]} />
    </>
  );
}

const PUSH_TEXT: Record<PushState, string> = {
  cargando: "Comprobando este dispositivo…",
  "no-disponible": "Este navegador o dispositivo no admite notificaciones. En iPhone funcionan al instalar la app («Agregar a pantalla de inicio»).",
  "sin-configurar": "Las notificaciones aún no están configuradas en el servidor (falta la clave VAPID).",
  bloqueado: "El navegador bloqueó las notificaciones de este sitio. Actívalas en los ajustes del navegador y vuelve aquí.",
  apagado: "Recibirás un aviso en este dispositivo cuando entre una reserva desde la web.",
  activo: "Este dispositivo recibe un aviso cuando entra una reserva desde la web.",
};

function PushSheet({ state, onChange }: { state: PushState; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const on = state === "activo";
  async function toggle() {
    setBusy(true);
    if (on) { await disablePush(); toast("Avisos apagados en este dispositivo"); }
    else { const err = await enablePush(); toast(err || "Avisos activados en este dispositivo"); }
    setBusy(false);
    onChange();
  }
  return (
    <>
      <SheetSub sub={PUSH_TEXT[state]} badge={on ? "Activos" : "Apagados"} tone={on ? G : N} />
      {(state === "apagado" || state === "activo") && <Actions items={[{ t: busy ? "Un momento…" : on ? "Apagar en este dispositivo" : "Activar en este dispositivo", kind: "p", icon: on ? "bell-off" : "bell", run: () => { if (!busy) void toggle(); } }]} />}
    </>
  );
}

function AutoBackupSheet({ runs }: { runs: BackupRun[] }) {
  const st = runsStatus(runs);
  const when = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <SheetSub sub="Cada madrugada (03:00, hora de Lima) se guarda una copia cifrada de todos los datos en un almacenamiento externo. Si la copia falla, aquí se ve el motivo." badge={st.badge} tone={st.tone === "ok" ? G : st.tone === "bad" ? E : N} />
      {runs.length === 0 && <div style={{ fontSize: 13, color: "var(--ink-500)" }}>Todavía no hay ejecuciones registradas.</div>}
      {runs.map((r) => (
        <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
          <b style={{ fontSize: 13, color: r.ok ? "var(--success-fg)" : "var(--error-fg)" }}>{r.ok ? "Correcta" : "Falló"} · {when(r.ran_at)}</b>
          <span style={{ fontSize: 12, color: "var(--ink-500)", overflowWrap: "anywhere" }}>{r.ok ? `${r.file ?? ""}${r.counts ? ` · ${countsText(r.counts)}` : ""}` : r.error}</span>
        </div>
      ))}
      <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Los archivos van cifrados con la clave de respaldo. Para abrir uno: <code>node scripts/descifrar-respaldo.mjs archivo.cifrado.json salida.json</code>. Guarda esa clave fuera del sistema: sin ella la copia no se puede abrir.</div>
    </>
  );
}

function BackupSheet({ kind }: { kind: "full" | "xlsx" }) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  async function run() {
    setErr(""); setMsg("");
    if (kind === "full" && pass && pass.length < 8) return setErr("La contraseña debe tener al menos 8 caracteres");
    if (kind === "full" && pass !== again) return setErr("Las contraseñas no coinciden");
    setBusy(true);
    try {
      if (kind === "xlsx") setMsg(`Descargado: ${await downloadExcel()}`);
      else {
        const r = await downloadBackup(pass);
        setMsg(`Descargado: ${r.file} · ${countsText(r.counts)}`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo generar el respaldo");
    }
    setBusy(false);
  }
  return (
    <>
      <SheetSub sub={kind === "full" ? "Una copia de todos los datos de la clínica (pacientes, citas, historia clínica, cobros, planes, inventario, personal y configuración) en un solo archivo." : "Un libro de Excel legible con pacientes, historia clínica, historia inicial, odontograma, planes de tratamiento, citas, cobros, archivos, auditorías y personal. Sirve para consultar, no para restaurar."} />
      {kind === "full" ? (
        <>
          <TextField label="Contraseña del archivo (recomendado)" type="password" value={pass} onChange={setPass} />
          {pass && <TextField label="Repite la contraseña" type="password" value={again} onChange={setAgain} />}
          <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Contiene datos de salud. Con contraseña el archivo se cifra en tu equipo antes de guardarse. <b>Si la pierdes, no se puede abrir</b>: guárdala en un lugar seguro.</div>
        </>
      ) : (
        <div style={{ fontSize: 12, color: "var(--warning-fg)", lineHeight: 1.5, fontWeight: 600 }}>Este archivo NO va cifrado y contiene datos personales: guárdalo en un lugar privado y bórralo cuando no lo necesites.</div>
      )}
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      {msg && <div role="status" style={{ fontSize: 13, color: "var(--success-fg)", fontWeight: 600 }}>{msg}</div>}
      <Actions items={[{ t: busy ? "Preparando…" : kind === "full" ? "Descargar respaldo" : "Descargar Excel", kind: "p", icon: "download", run: () => { if (!busy) void run(); } }]} />
    </>
  );
}

function StorageSheet() {
  const [s, setS] = useState<StorageStatus | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const load = () => { setErr(""); setTick((t) => t + 1); };
  useEffect(() => {
    let alive = true;
    fetchStorageStatus().then((d) => alive && setS(d)).catch((e) => alive && setErr(e instanceof Error ? e.message : "No se pudo consultar"));
    return () => { alive = false; };
  }, [tick]);
  if (err) return <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>;
  if (!s) return <div role="status" style={{ fontSize: 13, color: "var(--ink-500)" }}>Consultando…</div>;
  const ov = overall(s);
  const tone = { ok: ["var(--success-bg)", "var(--success-fg)", "var(--success-fg)"], warn: ["var(--warning-bg)", "var(--warning-fg)", "var(--warning-fg)"], bad: ["var(--error-bg)", "var(--error-fg)", "var(--error-fg)"] } as const;
  return (
    <>
      <div role="status" style={{ padding: "12px 14px", borderRadius: 12, background: tone[ov.level][0], color: tone[ov.level][1], fontWeight: 700, fontSize: 14, lineHeight: 1.5 }}>{ov.text}</div>
      {meters(s).map((m) => (
        <div key={m.key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}><b>{m.label}</b><span className="tnum">{m.key === "conns" ? `${m.used} de ${m.limit}` : `${fmtBytes(m.used)} de ${fmtBytes(m.limit)}`} · {Math.round(m.pct)} %</span></div>
          <div role="progressbar" aria-label={m.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.pct)} style={{ height: 12, borderRadius: 999, background: "var(--line)", overflow: "hidden" }}>
            <div style={{ width: `${Math.max(m.pct, m.used > 0 ? 1 : 0)}%`, height: "100%", background: tone[m.level][2] }} />
          </div>
          {m.key === "conns" && <span style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Hay {s.active ?? 0} {s.active === 1 ? "consulta activa" : "consultas activas"} ahora{s.cache_hit != null ? ` · la base responde desde memoria el ${s.cache_hit} % de las veces (cerca de 100 % es lo sano)` : ""}. La mayoría de las conexiones son de los servicios de Supabase y están inactivas.</span>}
          {m.key === "files" && <span style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Quedan {fmtBytes(m.left)}: unas <b>{Math.floor(m.left / AVG_PHOTO).toLocaleString("es-PE")}</b> fotos o radiografías comprimidas.</span>}
        </div>
      ))}
      <div className="tnum" style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14, padding: 12, borderRadius: 12, boxShadow: "inset 0 0 0 1px var(--line)" }}>
        <b>Detalle de archivos</b>
        <span>Documentos de pacientes: <b>{fmtBytes(s.files_bytes)}</b> ({s.files_count} {s.files_count === 1 ? "archivo" : "archivos"})</span>
        <span>Medios del sitio (fotos y videos de la web): <b>{fmtBytes(s.media_bytes)}</b></span>
        {s.top.length > 0 && (<><span style={{ marginTop: 6, fontWeight: 700 }}>Los más pesados</span>{s.top.map((t, i) => <span key={i} style={{ fontSize: 13, color: "var(--ink-500)", overflowWrap: "anywhere" }}>{fmtBytes(t.size)} · {t.name}</span>)}</>)}
      </div>
      <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Los límites son los del plan gratuito (1 GB de archivos, 500 MB de base de datos y 60 conexiones). La memoria y el procesador del servidor se ven solo en el panel de Supabase (Observability → Database). Las fotos se comprimen solas al subirlas. Con 70 % se muestra un aviso amarillo y con 90 %, rojo.</div>
      <Actions items={[{ t: "Actualizar", icon: "rotate-ccw", run: load }]} />
    </>
  );
}

function RestoreSheet() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [pass, setPass] = useState("");
  const [data, setData] = useState<BackupData | null>(null);
  const [mode, setMode] = useState<RestoreMode>("missing");
  const [withConfig, setWithConfig] = useState(false);
  const [sim, setSim] = useState<RestoreResult | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<RestoreResult | null>(null);
  const encrypted = text ? isEncryptedBackup(text) : false;
  const reset = () => { setData(null); setSim(null); setDone(null); setConfirm(""); setErr(""); };

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    reset();
    if (f.size > 40 * 1024 * 1024) return setErr("El archivo es demasiado grande (máximo 40 MB)");
    setFileName(f.name);
    setText(await f.text());
  }
  async function review() {
    setErr(""); setSim(null); setDone(null); setBusy(true);
    try {
      const d = await parseBackupText(text, pass);
      setData(d);
      setSim(await runRestore(d, mode, withConfig, true));
    } catch (e) { setData(null); setErr(e instanceof Error ? e.message : "No se pudo revisar el archivo"); }
    setBusy(false);
  }
  // Cambiar el modo o la configuración vuelve a calcular qué se haría.
  async function recompute(m: RestoreMode, cfg: boolean) {
    if (!data) return;
    setBusy(true); setErr("");
    try { setSim(await runRestore(data, m, cfg, true)); } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo calcular"); }
    setBusy(false);
  }
  async function apply() {
    if (!data || confirm.trim().toUpperCase() !== "RESTAURAR") return;
    setBusy(true); setErr("");
    try {
      await saveSafetyCopy(pass);
      setDone(await runRestore(data, mode, withConfig, false));
      setSim(null);
    } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo restaurar"); }
    setBusy(false);
  }
  const shown = done ?? sim;
  const total = shown ? Object.values(shown.tables).reduce((n, t) => n + t.inserted + t.updated, 0) : 0;
  return (
    <>
      <SheetSub sub="Elige un archivo de respaldo (el que descargaste aquí o uno de la copia automática, ya descifrado o con su contraseña). Se revisa primero y NO se borra nada: solo se recupera lo que falta." />
      <label style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 56, borderRadius: 14, border: "1.5px dashed var(--brand-300)", color: "var(--brand-text)", fontWeight: 700, fontSize: 14, cursor: "pointer", padding: 10, textAlign: "center" }}>
        <input type="file" accept=".json,application/json" onChange={(e) => void onFile(e)} aria-label="Archivo de respaldo" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }} />
        {fileName || "Elegir archivo de respaldo (.json)"}
      </label>
      {encrypted && <TextField label="Contraseña del respaldo" type="password" value={pass} onChange={(v) => { setPass(v); reset(); }} />}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>Qué restaurar</div>
        {([["missing", "Recuperar lo que falta", "Agrega lo que existe en la copia y hoy no está (por ejemplo, algo que se borró). Lo que ya está no se toca."], ["overwrite", "Recuperar y corregir con la copia", "Además de lo anterior, vuelve a poner la versión de la copia en lo que cambió desde entonces. Lo creado después de la copia se conserva."]] as const).map(([v, t, d2]) => (
          <button key={v} type="button" aria-pressed={mode === v} onClick={() => { setMode(v); void recompute(v, withConfig); }} style={{ cursor: "pointer", textAlign: "left", border: 0, borderRadius: 12, padding: "10px 12px", fontFamily: "inherit", background: mode === v ? "var(--brand-50)" : "var(--surface)", boxShadow: `inset 0 0 0 ${mode === v ? 2 : 1}px ${mode === v ? "var(--brand-500)" : "var(--line)"}`, color: "var(--ink-900)" }}>
            <b style={{ fontSize: 14 }}>{t}</b><span style={{ display: "block", fontSize: 12, color: "var(--ink-500)", lineHeight: 1.45 }}>{d2}</span>
          </button>
        ))}
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.4 }}>
          <input type="checkbox" checked={withConfig} onChange={(e) => { setWithConfig(e.target.checked); void recompute(mode, e.target.checked); }} style={{ width: 18, height: 18, marginTop: 1 }} />
          <span>Incluir la configuración (marca, medios, permisos y módulos como planes, inventario y descuentos). {mode === "overwrite" ? "Reemplaza la configuración actual por la de la copia." : "Solo se agrega lo que falte."}</span>
        </label>
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: "var(--error-fg)", fontWeight: 600 }}>{err}</div>}
      <Actions items={[{ t: busy ? "Revisando…" : "Revisar el respaldo", kind: data ? undefined : "p", icon: "search", run: () => { if (!busy && text) void review(); } }]} />
      {data && shown && (
        <div role="status" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12, borderRadius: 12, background: "var(--brand-50)", fontSize: 13, lineHeight: 1.5 }}>
          <b>{done ? "Restauración terminada" : "Esto es lo que se haría"} · copia del {new Date(data.createdAt).toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</b>
          {Object.entries(shown.tables).map(([k, t]) => (
            <span key={k} className="tnum">{TABLE_LABEL[k] ?? k}: <b>{t.inserted}</b> {done ? "recuperados" : "por recuperar"}{mode === "overwrite" ? <>, <b>{t.updated}</b> {done ? "corregidos" : "por corregir"}</> : null}{t.skipped ? <span style={{ color: "var(--warning-fg)" }}> · {t.skipped} omitidos{t.errors[0] ? ` (${t.errors[0]})` : ""}</span> : null}</span>
          ))}
          <span style={{ color: "var(--ink-500)" }}>{total === 0 ? "No hay nada que recuperar: los datos actuales ya tienen todo lo de la copia." : `${total} registros ${done ? "restaurados" : "se restaurarían"}.`} Los archivos subidos (radiografías, fotos, PDF) no van dentro de este respaldo.</span>
        </div>
      )}
      {data && sim && !done && total > 0 && (
        <>
          <TextField label="Para confirmar, escribe RESTAURAR" value={confirm} onChange={setConfirm} />
          <div style={{ fontSize: 12, color: "var(--ink-500)", lineHeight: 1.5 }}>Antes de restaurar se descarga en tu equipo una copia del estado actual, por si necesitas volver atrás. Todo se aplica de una sola vez: si algo falla, no queda nada a medias.</div>
          <Actions items={[{ t: busy ? "Restaurando…" : "Restaurar ahora", kind: "p", icon: "rotate-ccw", off: busy || confirm.trim().toUpperCase() !== "RESTAURAR", run: () => void apply() }]} />
        </>
      )}
      {done && <Actions items={[{ t: "Recargar la página con los datos restaurados", kind: "p", icon: "rotate-ccw", run: () => window.location.reload() }]} />}
    </>
  );
}

function NotifSheet({ n, on, onDone }: { n: [string, string, string]; on: boolean; onDone: () => void }) {
  return (
    <>
      <SheetSub sub={n[2]} badge={on ? "Activa" : "Apagada"} tone={on ? G : N} />
      <Actions items={[{ t: on ? "Apagar" : "Activar", kind: "p", icon: on ? "bell-off" : "bell", run: () => { const prev = modStore.get(); saveMod({ ...prev, notif: { ...prev.notif, [n[0]]: !on } }, n[1] + (on ? " apagada" : " activada"), prev); onDone(); } }]} />
    </>
  );
}

const ROLE_DESC: Record<Role, string> = {
  Administrador: "Acceso total: configuración, usuarios, anular y corregir cobros, reabrir odontogramas.",
  Doctor: "Atiende pacientes: aparece en la agenda y en la reserva web, y firma la historia clínica.",
  Asistente: "Trabaja la agenda, los pacientes, el inventario y los servicios según la matriz de permisos.",
  Contable: "Solo lectura: finanzas, reportes e inventario (y lo que se le asigne). Si tiene otro perfil, este no la limita.",
};

/** Elige uno o varios perfiles; muestra qué módulos verá la persona con la suma de todos. */
function ProfilesPicker({ value, onChange }: { value: Role[]; onChange: (r: Role[]) => void }) {
  const [perms] = permsStore.useStore();
  const roles = normalizeRoles(value);
  const modules = perms.map((p) => p[0]).filter((m) => canAccess(perms, roles, m));
  const toggle = (r: Role) => onChange(roles.includes(r) ? roles.filter((x) => x !== r) : normalizeRoles([...roles, r]));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {ROLES.map((r) => {
        const on = roles.includes(r);
        return (
          <button key={r} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(r)} style={{ cursor: "pointer", textAlign: "left", display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 14px", borderRadius: 12, border: 0, fontFamily: "inherit", color: "var(--ink-900)", background: on ? "var(--brand-50)" : "var(--surface)", boxShadow: on ? "inset 0 0 0 2px var(--brand-500)" : "inset 0 0 0 1px var(--line)" }}>
            <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: on ? "var(--brand-700)" : "transparent", boxShadow: on ? "none" : "inset 0 0 0 2px var(--ink-300)", color: "#fff", fontSize: 14, fontWeight: 800 }}>{on ? "✓" : ""}</span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><b style={{ fontSize: 15 }}>{r}</b><span style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.45 }}>{ROLE_DESC[r]}</span></span>
          </button>
        );
      })}
      <div role="status" style={{ padding: "10px 12px", borderRadius: 12, background: "var(--muted)", fontSize: 13, lineHeight: 1.5 }}>
        {roles.length ? <><b>Perfil principal: {principalRole(roles)}</b>{roles.length > 1 ? ` · suma los accesos de ${roles.join(" + ")}` : ""}<br />Verá: {modules.length ? modules.join(", ") : "solo el Inicio"}{roles.includes("Administrador") && !modules.includes("Configuración") ? " y Configuración" : ""}.</> : "Elige al menos un perfil."}
      </div>
    </div>
  );
}

/** Perfiles de una persona del equipo: se pueden sumar según la necesidad (por ejemplo, el dueño es Administrador y Doctor). */
function ProfilesSheet({ rec, onDone }: { rec: StaffUser; onDone: () => void }) {
  const { data: d } = useMod();
  const [roles, setRoles] = useState<Role[]>(rolesOf(rec));
  const [titulo, setTitulo] = useState(rec.titulo ?? "");
  const [cmp, setCmp] = useState(rec.cmp ?? "");
  const isDoc = roles.includes("Doctor");
  const admins = d.users.filter((u) => u.rol === "Administrador" && u.on).length;
  function save() {
    if (!roles.length) return toast("Elige al menos un perfil");
    if (isDoc && !titulo) return toast("Elige el tratamiento: Dr. o Dra.");
    if (isDoc && !/^\d{4,6}$/.test(cmp.trim())) return toast("Indica el N.º de colegiatura (4 a 6 dígitos)");
    if (rec.rol === "Administrador" && principalRole(roles) !== "Administrador" && admins <= 1) return toast("Debe quedar al menos un administrador");
    const agenda = rec.agenda ?? (isDoc && !isRemote ? nextAgenda(d.users) : undefined);
    const { roles: _r, titulo: _t, ...base } = rec; void _r; void _t;
    const item: StaffUser = { ...base, rol: principalRole(roles), cmp: isDoc ? cmp.trim() : rec.cmp, ...(roles.length > 1 ? { roles: normalizeRoles(roles) } : {}), ...(isDoc ? { titulo } : rec.titulo ? { titulo: rec.titulo } : {}), ...(agenda ? { agenda } : {}) };
    const prev = modStore.get();
    saveMod({ ...prev, users: prev.users.map((u) => (u.id === rec.id ? item : u)) }, `Perfiles de ${rec.nom.split(" ")[0]} actualizados: ${normalizeRoles(roles).join(" + ")}`, prev);
    onDone();
  }
  return (
    <>
      <SheetSub sub="Marca todos los perfiles que necesite esta persona. Los accesos se suman: por ejemplo, el dueño puede ser Administrador y Doctor a la vez." badge={`${roles.length} ${roles.length === 1 ? "perfil" : "perfiles"}`} tone={G} />
      <ProfilesPicker value={roles} onChange={setRoles} />
      {isDoc && <ChipField label="Tratamiento" value={titulo as "Dr." | "Dra."} options={["Dr.", "Dra."] as const} onChange={setTitulo} />}
      {isDoc && <TextField label="N.º de colegiatura (CMP)" value={cmp} num onChange={setCmp} />}
      <Actions items={[{ t: "Guardar perfiles", kind: "p", icon: "save", run: save }]} />
    </>
  );
}

function RolesSheet({ initial }: { initial: Role }) {
  const [perms] = permsStore.useStore();
  const [role, setRole] = useState<Role>(initial);
  const col = ROLES.indexOf(role) + 1;
  const val = (p: PermRow) => (role === "Contable" ? (p[4] === undefined ? ((CONTABLE_MODULES as readonly string[]).includes(p[0]) ? 1 : 0) : p[4]) : p[col as 1 | 2 | 3]);
  const shown = role === "Contable" ? perms.filter((p) => p[0] !== "Configuración") : perms;
  const allowed = shown.filter((p) => val(p)).length;
  function toggle(i: number) {
    if (role === "Administrador") return toast("El administrador siempre tiene acceso total");
    const np: PermRow[] = perms.map((x) => [...x] as PermRow);
    if (role === "Contable") np[i][4] = val(np[i]) ? 0 : 1;
    else np[i][col as 2 | 3] = np[i][col as 2 | 3] ? 0 : 1;
    permsStore.set(np);
  }
  return (
    <>
      <SheetSub sub={role === "Contable" ? "Toca un módulo para que el Contable lo vea. Siempre es de solo lectura: puede consultar y exportar, nunca crear, editar ni anular. Se guarda al instante." : "Toca un módulo para permitir o quitar el acceso a este rol. Se guarda al instante."} badge={`${allowed} de ${shown.length} módulos`} tone={G} />
      <ChipField label="Rol" value={role} options={ROLES} onChange={setRole} />
      <Actions items={perms.map((p, i) => ({ p, i })).filter(({ p }) => shown.includes(p)).map(({ p, i }) => {
        const on = !!val(p);
        return { t: `${p[0]} · ${on ? (role === "Contable" ? "Solo lectura" : "Permitido") : "Sin acceso"}`, icon: on ? ("check" as const) : ("lock" as const), run: () => toggle(i), tone: on ? G : undefined };
      })} />
    </>
  );
}

const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** Citas futuras (no canceladas) que quedarían fuera del horario nuevo. */
function outsideCount(next: Schedule): number {
  const today = todayISO();
  return agendaStore.get().appts.filter((a) => {
    if (a.date < today || a.st === "cancelada" || a.st === "bloqueo") return false;
    const w = dayWindow(a.date, next);
    return !w || a.slot < w.from || a.slot + a.dur > w.to;
  }).length;
}

function saveSchedule(next: Schedule, msg: string) {
  const prev = brandStore.get();
  brandStore.update((b) => ({ ...b, schedule: next }));
  const n = outsideCount(next);
  toast(n ? `${msg} · ${n} cita(s) futuras quedan fuera del horario: revísalas en la agenda` : msg, () => brandStore.set(prev));
}

function DayForm({ day, onDone }: { day: number; onDone: () => void }) {
  const brand = useBrand();
  const sch = scheduleOf(brand.schedule);
  const cur = sch.days[day];
  const [open, setOpen] = useState<"Abierto" | "Descanso">(cur.open ? "Abierto" : "Descanso");
  const [from, setFrom] = useState(cur.from);
  const [to, setTo] = useState(cur.to);
  const sel: React.CSSProperties = { height: 48, borderRadius: 12, border: 0, boxShadow: "inset 0 0 0 1px var(--line)", padding: "0 14px", fontSize: 15, background: "var(--surface)", color: "inherit", fontFamily: "inherit", width: "100%" };
  const bad = open === "Abierto" && to <= from;
  const apply = (days: number[]) => {
    if (bad) return toast("La hora de cierre debe ser posterior a la de apertura");
    const next: Schedule = { ...sch, days: sch.days.map((d, i) => (days.includes(i) ? { open: open === "Abierto", from, to } : d)) };
    saveSchedule(next, days.length > 1 ? "Horario actualizado para varios días" : "Horario actualizado");
    onDone();
  };
  return (
    <>
      <SheetSub sub="Fuera de este horario no se pueden crear citas, ni en la agenda ni en la reserva web." />
      <ChipField label="Estado" value={open} options={["Abierto", "Descanso"] as const} onChange={setOpen} />
      {open === "Abierto" && (
        <>
          <Field label="Abre"><select aria-label="Abre" style={sel} value={from} onChange={(e) => setFrom(+e.target.value)}>{Array.from({ length: 96 }, (_, k) => <option key={k} value={k}>{hm(k)}</option>)}</select></Field>
          <Field label="Cierra"><select aria-label="Cierra" style={sel} value={to} onChange={(e) => setTo(+e.target.value)}>{Array.from({ length: 96 }, (_, k) => <option key={k + 1} value={k + 1}>{hm(k + 1)}</option>)}</select></Field>
          {bad && <div role="alert" style={{ color: "var(--error-fg)", fontSize: 13, fontWeight: 600 }}>La hora de cierre debe ser posterior a la de apertura.</div>}
        </>
      )}
      <Actions items={[
        { t: "Guardar", kind: "p", icon: "save", run: () => apply([day]) },
        { t: day === 6 || day === 0 ? "Aplicar a sábado y domingo" : "Aplicar a lunes–viernes", icon: "check", run: () => apply(day === 6 || day === 0 ? [6, 0] : [1, 2, 3, 4, 5]) },
      ]} />
    </>
  );
}

function ClosureForm({ rec, onDone }: { rec?: { id: string; date: string; label: string }; onDone: () => void }) {
  const brand = useBrand();
  const sch = scheduleOf(brand.schedule);
  const [date, setDate] = useState(rec?.date ?? "");
  const [label, setLabel] = useState(rec?.label ?? "");
  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast("Elige la fecha");
    if (sch.closures.some((c) => c.date === date && c.id !== rec?.id)) return toast("Ya hay un cierre en esa fecha");
    const item = { id: rec?.id ?? uid(), date, label: label.trim() };
    saveSchedule({ ...sch, closures: rec ? sch.closures.map((c) => (c.id === rec.id ? item : c)) : [...sch.closures, item] }, rec ? "Cierre actualizado" : "Cierre especial agregado");
    onDone();
  };
  return (
    <>
      <SheetSub sub="Feriados, vacaciones u otros días en que la clínica no atiende. Ese día no se podrán crear citas." />
      <TextField label="Fecha (AAAA-MM-DD)" type="date" value={date} onChange={setDate} />
      <TextField label="Motivo (opcional)" value={label} onChange={setLabel} />
      <Actions items={[
        { t: rec ? "Guardar cambios" : "Agregar cierre", kind: "p", icon: "save", run: save },
        ...(rec ? [{ t: "Quitar cierre", kind: "x" as const, icon: "trash-2" as const, run: () => { saveSchedule({ ...sch, closures: sch.closures.filter((c) => c.id !== rec.id) }, "Cierre quitado"); onDone(); } }] : []),
      ]} />
    </>
  );
}
