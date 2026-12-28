"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "@/components/ui/Icon";
import ThemeToggle from "@/components/ThemeToggle";
import Toaster from "@/components/intranet/Toaster";
import { Modal, CloseBtn, Notice, Segmented, btnOutline, btnPrimary, fieldStyle, labelStyle } from "@/components/ui/kit";
import { inviteStaff, mfaConfirm, mfaEnroll, signInWithPassword, signOutRemote, useAuth, verifyMfa } from "@/lib/backend/auth";
import { getClient } from "@/lib/backend/client";
import { MULTI_TENANT, PLATFORM_DOMAIN, isRemote } from "@/lib/backend/config";
import { todayISO } from "@/lib/dates";
import { useMounted } from "@/lib/hooks";
import type { LicenseState } from "@/lib/license";
import {
  type ClinicRow, type LogEntry, MODULE_OPTIONS, PERIOD_LABEL, type Payment, type Period, type Plan, type PlatformStatus, STATE_LABEL,
  bytesText, countByState, defaultExpiry, monthlyRevenue, platformApi, slugOk, slugify, usageText,
} from "@/lib/platform";
import { toast } from "@/lib/toast";

/** Panel del administrador de la plataforma: consultorios, licencias, pagos, dominios y planes. No muestra datos de pacientes. */

const api = () => platformApi(getClient());
const card: React.CSSProperties = { background: "var(--surface)", borderRadius: 16, boxShadow: "inset 0 0 0 1px var(--line)", padding: 16 };
const h2: React.CSSProperties = { fontSize: 16, fontWeight: 800, margin: "0 0 10px" };
const grid = (min = 160): React.CSSProperties => ({ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 12 });
const small: React.CSSProperties = { fontSize: 12, color: "var(--ink-500)" };
const btnSm = (extra: React.CSSProperties = {}): React.CSSProperties => ({ ...btnOutline, minHeight: 36, padding: "0 12px", fontSize: 13, ...extra });
const money = (n: number | null | undefined) => (n == null ? "—" : `S/ ${Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const fdate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const numOrNull = (v: string): number | null => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))) || 0);
const numStr = (n: number | null | undefined) => (n == null ? "" : String(n));
const clinicUrl = (c: ClinicRow) => (c.domains[0] ? `https://${c.domains[0]}` : MULTI_TENANT ? `https://${c.slug}.${PLATFORM_DOMAIN}` : "");

const STATE_TONE: Record<LicenseState, [string, string]> = {
  activa: ["var(--success-bg)", "var(--success-fg)"],
  gracia: ["var(--warning-bg)", "var(--warning-fg)"],
  vencida: ["var(--error-bg)", "var(--error-fg)"],
  suspendida: ["var(--muted)", "var(--ink-500)"],
};
function StateBadge({ s }: { s: LicenseState }) {
  const [bg, fg] = STATE_TONE[s];
  return <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: bg, color: fg, whiteSpace: "nowrap" }}>{STATE_LABEL[s]}</span>;
}

export default function Plataforma() {
  const mounted = useMounted();
  const auth = useAuth();
  const signedIn = auth.status === "ready" || auth.status === "denied";
  // Paso de la cuenta según la base (por cuenta y por intento: al cambiar de cuenta o activar el doble factor se vuelve a preguntar).
  const [check, setCheck] = useState<{ key: string; st: PlatformStatus } | null>(null);
  const [round, setRound] = useState(0);
  const key = `${auth.email}|${round}`;
  const st = signedIn && check && check.key === key ? check.st : null;

  useEffect(() => {
    if (!signedIn) return;
    api().status().then((s) => setCheck({ key, st: s })).catch(() => setCheck({ key, st: "no" }));
  }, [signedIn, key]);

  if (!mounted) return null;
  if (!isRemote) return <Shell><Notice tone="info" icon="info">El panel de la plataforma necesita la base de datos conectada (variables de Supabase).</Notice></Shell>;
  if (auth.status === "loading" || (signedIn && st === null)) return <Shell><p style={small}>Cargando…</p></Shell>;
  if (auth.status === "mfa") return <Shell><MfaForm /></Shell>;
  if (!signedIn) return <Shell><LoginForm /></Shell>;
  if (st === "activar") return <Shell email={auth.email}><MfaSetup onDone={() => setRound((r) => r + 1)} /></Shell>;
  if (st === "verificar") return <Shell email={auth.email}><MfaForm onDone={() => setRound((r) => r + 1)} /></Shell>;
  if (st !== "ok") {
    return (
      <Shell email={auth.email}>
        <Notice tone="error" icon="triangle-alert">La cuenta {auth.email} no administra la plataforma. Si deberías tener acceso, pide que te agreguen como administrador de la plataforma.</Notice>
      </Shell>
    );
  }
  return <Shell email={auth.email}><Dashboard /></Shell>;
}

function Shell({ children, email }: { children: React.ReactNode; email?: string }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg, var(--muted))", color: "var(--ink-900)" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 20px", borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
        <Icon name="shield-check" style={{ color: "var(--brand-text)" }} />
        <b style={{ flex: 1, fontSize: 17 }}>DentAssist · Plataforma</b>
        {email && <span style={small}>{email}</span>}
        <ThemeToggle style={{ borderRadius: 12 }} />
        {email && <button type="button" style={btnSm()} onClick={() => void signOutRemote()}>Cerrar sesión</button>}
      </header>
      <main style={{ maxWidth: 1180, margin: "0 auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>{children}</main>
      <Toaster />
    </div>
  );
}

function LoginForm() {
  const [f, setF] = useState({ email: "", pass: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await signInWithPassword(f.email.trim(), f.pass);
    setBusy(false);
    if (r) setErr(/not confirmed/i.test(r.message) ? "Confirma tu correo primero" : "Correo o contraseña incorrectos");
  }
  return (
    <form onSubmit={go} style={{ ...card, maxWidth: 400, margin: "40px auto", display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
      <h1 style={{ fontSize: 22, margin: 0 }}>Ingreso al panel</h1>
      <label style={labelStyle}>Correo<input style={fieldStyle} type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label style={labelStyle}>Contraseña<input style={fieldStyle} type="password" autoComplete="current-password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} /></label>
      {err && <Notice tone="error">{err}</Notice>}
      <button type="submit" style={btnPrimary(!busy)} disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
    </form>
  );
}

function MfaForm({ onDone }: { onDone?: () => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const m = await verifyMfa(code);
    if (m) setErr(m);
    else onDone?.();
  }
  return (
    <form onSubmit={go} style={{ ...card, maxWidth: 400, margin: "40px auto", display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
      <h1 style={{ fontSize: 22, margin: 0 }}>Doble factor</h1>
      <label style={labelStyle}>Código de 6 dígitos<input style={fieldStyle} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {err && <Notice tone="error">{err}</Notice>}
      <button type="submit" style={btnPrimary()}>Verificar</button>
    </form>
  );
}

/** Primera entrada al panel: el doble factor es obligatorio para administrar la plataforma. */
function MfaSetup({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function start() {
    setBusy(true); setErr("");
    const r = await mfaEnroll();
    setBusy(false);
    if ("error" in r) return setErr(r.error);
    setSetup(r);
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!setup || code.replace(/\D/g, "").length !== 6) return setErr("Escribe los 6 dígitos que muestra la app");
    setBusy(true); setErr("");
    const m = await mfaConfirm(setup.id, code);
    setBusy(false);
    if (m) return setErr(m);
    toast("Doble factor activado");
    onDone();
  }
  return (
    <form onSubmit={confirm} style={{ ...card, maxWidth: 440, margin: "40px auto", display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
      <h1 style={{ fontSize: 22, margin: 0 }}>Activa el doble factor</h1>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Para administrar la plataforma es obligatorio un segundo paso: además de la contraseña, un código de 6 dígitos de tu celular que cambia cada 30 segundos.</p>
      {!setup ? (
        <button type="button" style={btnPrimary(!busy)} disabled={busy} onClick={() => void start()}>{busy ? "Un momento…" : "Empezar"}</button>
      ) : (
        <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>1. Instala <b>Google Authenticator</b> o <b>Microsoft Authenticator</b>.<br />2. Escanea este código QR (o escribe la clave a mano).<br />3. Escribe el código de 6 dígitos que muestra la app.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Código QR para la app de autenticación" width={180} height={180} style={{ background: "#fff", borderRadius: 12, padding: 8, alignSelf: "center" }} />
          <code style={{ fontSize: 13, overflowWrap: "anywhere", textAlign: "center" }}>{setup.secret}</code>
          <label style={labelStyle}>Código de 6 dígitos<input style={fieldStyle} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
          <button type="submit" style={btnPrimary(!busy)} disabled={busy}>{busy ? "Verificando…" : "Confirmar y activar"}</button>
        </>
      )}
      {err && <Notice tone="error">{err}</Notice>}
    </form>
  );
}

function Dashboard() {
  const [tab, setTab] = useState<"clinics" | "plans">("clinics");
  const [clinics, setClinics] = useState<ClinicRow[] | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"todos" | LicenseState>("todos");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");

  const reload = useCallback(
    () => Promise.all([api().clinics(), api().plans()]).then(([c, p]) => { setClinics(c); setPlans(p); setErr(""); }, (e: Error) => setErr(e.message)),
    [],
  );
  useEffect(() => { reload(); }, [reload]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (clinics ?? []).filter((c) =>
      (state === "todos" || c.effective?.state === state) &&
      (!t || c.name.toLowerCase().includes(t) || c.slug.includes(t) || c.domains.some((d) => d.includes(t)) || (c.license?.ruc ?? "").includes(t)));
  }, [clinics, q, state]);

  if (err) return <Notice tone="error" icon="triangle-alert">{err}</Notice>;
  if (!clinics) return <p style={small}>Cargando consultorios…</p>;
  const counts = countByState(clinics);
  const selected = clinics.find((c) => c.id === open) ?? null;

  return (
    <>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div role="tablist" aria-label="Sección" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--line)" }}>
          {([["clinics", "Consultorios"], ["plans", "Planes"]] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              style={{ cursor: "pointer", border: 0, borderRadius: 10, padding: "8px 16px", fontWeight: 700, fontSize: 14, fontFamily: "inherit", background: tab === k ? "var(--grad-btn)" : "transparent", color: tab === k ? "#fff" : "inherit" }}>{label}</button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {tab === "clinics" && <button type="button" style={btnPrimary()} onClick={() => setCreating(true)}><Icon name="plus" size={18} />&nbsp;Nuevo consultorio</button>}
      </div>

      {tab === "plans" ? <PlansTab plans={plans} onSaved={reload} /> : (
        <>
          <div style={grid(150)}>
            <Kpi label="Consultorios" value={String(clinics.length)} />
            <Kpi label="Activos" value={String(counts.activa)} tone="success" />
            <Kpi label="En gracia" value={String(counts.gracia)} tone="warning" />
            <Kpi label="Vencidos" value={String(counts.vencida)} tone="error" />
            <Kpi label="Suspendidos" value={String(counts.suspendida)} />
            <Kpi label="Ingreso mensual estimado" value={money(monthlyRevenue(clinics))} />
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input style={{ ...fieldStyle, flex: "1 1 240px", width: "auto" }} placeholder="Buscar por nombre, identificador, dominio o RUC" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar consultorio" />
            <select style={{ ...fieldStyle, width: 180 }} value={state} onChange={(e) => setState(e.target.value as typeof state)} aria-label="Filtrar por estado">
              <option value="todos">Todos los estados</option>
              {(Object.keys(STATE_LABEL) as LicenseState[]).map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {list.length === 0 && <p style={small}>No hay consultorios con ese filtro.</p>}
            {list.map((c) => <ClinicCard key={c.id} c={c} onOpen={() => setOpen(c.id)} />)}
          </div>
        </>
      )}

      {creating && <NewClinic plans={plans} onClose={() => setCreating(false)} onCreated={async (id) => { await reload(); setCreating(false); setOpen(id); }} />}
      {selected && <ClinicDetail c={selected} plans={plans} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "success" | "warning" | "error" }) {
  return (
    <div style={{ ...card, padding: 14 }}>
      <div style={small}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: tone ? `var(--${tone}-fg)` : undefined }}>{value}</div>
    </div>
  );
}

function ClinicCard({ c, onOpen }: { c: ClinicRow; onOpen: () => void }) {
  const e = c.effective;
  const url = clinicUrl(c);
  return (
    <button type="button" onClick={onOpen} style={{ ...card, cursor: "pointer", textAlign: "left", border: 0, fontFamily: "inherit", color: "inherit", display: "grid", gridTemplateColumns: "minmax(200px, 2fr) repeat(auto-fit, minmax(110px, 1fr))", gap: 12, alignItems: "center" }}>
      <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <b style={{ fontSize: 15 }}>{c.name}</b>
        <span style={{ ...small, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{url ? url.replace("https://", "") : c.slug}</span>
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
        {e ? <StateBadge s={e.state} /> : <StateBadge s="vencida" />}
        <span style={small}>{e?.plan ?? "Sin licencia"}</span>
      </span>
      <Stat label="Vence" value={e?.expires_on ? fdate(e.expires_on) : "No vence"} />
      <Stat label="Usuarios" value={usageText(c.usage.users, e?.max_users)} />
      <Stat label="Doctores" value={usageText(c.usage.doctors, e?.max_doctors)} />
      <Stat label="Almacenamiento" value={`${bytesText(c.usage.storage_bytes)}${e?.storage_mb ? ` / ${bytesText(e.storage_mb * 1024 * 1024)}` : ""}`} />
      <Stat label="Pacientes · citas 30 d" value={`${c.usage.patients} · ${c.usage.appts_30d}`} />
    </button>
  );
}
const Stat = ({ label, value }: { label: string; value: string }) => (
  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={small}>{label}</span><b style={{ fontSize: 14 }}>{value}</b></span>
);

// ───────── Alta ─────────
function NewClinic({ plans, onClose, onCreated }: { plans: Plan[]; onClose: () => void; onCreated: (id: string) => void }) {
  const today = todayISO();
  const first = plans.find((p) => p.active) ?? plans[0];
  const [f, setF] = useState({ name: "", slug: "", slugTouched: false, plan_id: first?.id ?? "free", expires_on: defaultExpiry(first?.period ?? "gratis", today) ?? "", admin_nom: "", admin_dni: "", admin_mail: "", admin_tel: "", ruc: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const plan = plans.find((p) => p.id === f.plan_id);
  const noExpiry = plan?.period === "gratis" || plan?.period === "permanente";
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!slugOk(f.slug)) return setErr("Identificador inválido: de 3 a 40 letras minúsculas, números o guiones.");
    setBusy(true); setErr("");
    try {
      const id = await api().createClinic({
        name: f.name, slug: f.slug, plan_id: f.plan_id, expires_on: noExpiry ? null : f.expires_on || null,
        admin_nom: f.admin_nom, admin_dni: f.admin_dni, admin_mail: f.admin_mail, admin_tel: f.admin_tel, ruc: f.ruc, notes: f.notes,
      });
      toast("Consultorio creado");
      onCreated(id);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal label="Nuevo consultorio" onClose={onClose} width={640}>
      <form onSubmit={save} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center" }}><h2 style={{ ...h2, flex: 1, margin: 0 }}>Nuevo consultorio</h2><CloseBtn onClick={onClose} /></div>
        <div style={grid(220)}>
          <label style={labelStyle}>Nombre del consultorio<input style={fieldStyle} required value={f.name} onChange={(e) => set({ name: e.target.value, ...(f.slugTouched ? {} : { slug: slugify(e.target.value) }) })} /></label>
          <label style={labelStyle}>Identificador (no se cambia después)<input style={fieldStyle} required value={f.slug} onChange={(e) => set({ slug: slugify(e.target.value), slugTouched: true })} /></label>
        </div>
        {MULTI_TENANT && f.slug && <span style={small}>Dirección: https://{f.slug}.{PLATFORM_DOMAIN} (luego puedes agregar su dominio propio)</span>}
        <div style={grid(220)}>
          <label style={labelStyle}>Plan
            <select style={fieldStyle} value={f.plan_id} onChange={(e) => { const p = plans.find((x) => x.id === e.target.value); set({ plan_id: e.target.value, expires_on: defaultExpiry(p?.period ?? "mensual", today) ?? "" }); }}>
              {plans.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} · {PERIOD_LABEL[p.period]}{p.price_pen != null ? ` · ${money(p.price_pen)}` : ""}</option>)}
            </select>
          </label>
          <label style={labelStyle}>Vence{noExpiry ? " (este plan no vence)" : ""}<input style={fieldStyle} type="date" disabled={noExpiry} value={noExpiry ? "" : f.expires_on} onChange={(e) => set({ expires_on: e.target.value })} /></label>
        </div>
        <h3 style={{ ...h2, fontSize: 14, margin: "6px 0 0" }}>Administrador del consultorio</h3>
        <div style={grid(220)}>
          <label style={labelStyle}>Nombre completo<input style={fieldStyle} required value={f.admin_nom} onChange={(e) => set({ admin_nom: e.target.value })} /></label>
          <label style={labelStyle}>DNI<input style={fieldStyle} required inputMode="numeric" maxLength={8} value={f.admin_dni} onChange={(e) => set({ admin_dni: e.target.value.replace(/\D/g, "") })} /></label>
          <label style={labelStyle}>Correo (con el que entrará)<input style={fieldStyle} required type="email" value={f.admin_mail} onChange={(e) => set({ admin_mail: e.target.value })} /></label>
          <label style={labelStyle}>Teléfono<input style={fieldStyle} value={f.admin_tel} onChange={(e) => set({ admin_tel: e.target.value })} /></label>
          <label style={labelStyle}>RUC (para tu facturación)<input style={fieldStyle} inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => set({ ruc: e.target.value.replace(/\D/g, "") })} /></label>
        </div>
        <label style={labelStyle}>Notas internas<textarea style={{ ...fieldStyle, height: 70, padding: 10 }} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        {err && <Notice tone="error">{err}</Notice>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" style={btnOutline} onClick={onClose}>Cancelar</button>
          <button type="submit" style={btnPrimary(!busy)} disabled={busy}>{busy ? "Creando…" : "Crear consultorio"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ───────── Detalle ─────────
function ClinicDetail({ c, plans, onClose, onChanged }: { c: ClinicRow; plans: Plan[]; onClose: () => void; onChanged: () => Promise<void> }) {
  const [section, setSection] = useState<"licencia" | "pago" | "acceso" | "historial">("licencia");
  const e = c.effective;
  const suspended = c.license?.status === "suspendida";

  async function toggleSuspend() {
    const next = suspended ? "activa" : "suspendida";
    if (!suspended && !window.confirm(`¿Suspender ${c.name}? Su personal dejará de ver los datos y la web no aceptará reservas hasta que lo reactives.`)) return;
    try { await api().updateLicense(c.id, { status: next }); toast(suspended ? "Consultorio reactivado" : "Consultorio suspendido"); await onChanged(); } catch (x) { toast((x as Error).message); }
  }

  return (
    <Modal label={c.name} onClose={onClose} width={820}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ ...h2, margin: 0, fontSize: 20 }}>{c.name}</h2>
            <span style={small}>{c.slug} · alta {fdate(c.created_at)}{clinicUrl(c) && <> · <a href={clinicUrl(c)} target="_blank" rel="noreferrer" style={{ color: "var(--brand-text)" }}>{clinicUrl(c).replace("https://", "")}</a></>}</span>
          </div>
          {e && <StateBadge s={e.state} />}
          <CloseBtn onClick={onClose} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Segmented small options={[["licencia", "Licencia"], ["pago", "Registrar pago"], ["acceso", "Acceso y dominios"], ["historial", "Historial"]]} value={section} onChange={setSection} label="Sección" />
          <span style={{ flex: 1 }} />
          <button type="button" style={btnSm({ color: suspended ? "var(--success-fg)" : "var(--error-fg)" })} onClick={() => void toggleSuspend()}>{suspended ? "Reactivar" : "Suspender"}</button>
        </div>
        {section === "licencia" && <LicenseForm c={c} plans={plans} onSaved={onChanged} />}
        {section === "pago" && <PaymentForm c={c} plans={plans} onSaved={async () => { await onChanged(); setSection("historial"); }} />}
        {section === "acceso" && <AccessForm c={c} onSaved={onChanged} />}
        {section === "historial" && <History clinicId={c.id} />}
      </div>
    </Modal>
  );
}

function LicenseForm({ c, plans, onSaved }: { c: ClinicRow; plans: Plan[]; onSaved: () => Promise<void> }) {
  const l = c.license;
  const [f, setF] = useState(() => ({
    name: c.name, plan_id: l?.plan_id ?? "free", expires_on: l?.expires_on ?? "", grace_days: String(l?.grace_days ?? 7), price_pen: numStr(l?.price_pen),
    max_users: numStr(l?.max_users), max_doctors: numStr(l?.max_doctors), max_sedes: numStr(l?.max_sedes), storage_mb: numStr(l?.storage_mb),
    ownModules: l?.modules != null, modules: l?.modules ?? [], contact_name: l?.contact_name ?? "", contact_phone: l?.contact_phone ?? "", contact_mail: l?.contact_mail ?? "", ruc: l?.ruc ?? "", notes: l?.notes ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const plan = plans.find((p) => p.id === f.plan_id);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const noExpiry = plan?.period === "permanente";
  const planModules = plan?.modules ?? [];
  const mods = f.ownModules ? f.modules : planModules;

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    try {
      await api().updateLicense(c.id, {
        name: f.name, plan_id: f.plan_id, expires_on: noExpiry ? null : f.expires_on || null, grace_days: Number(f.grace_days) || 0,
        price_pen: f.price_pen.trim() === "" ? null : Number(f.price_pen),
        max_users: numOrNull(f.max_users), max_doctors: numOrNull(f.max_doctors), max_sedes: numOrNull(f.max_sedes), storage_mb: numOrNull(f.storage_mb),
        modules: f.ownModules ? f.modules : null,
        contact_name: f.contact_name, contact_phone: f.contact_phone, contact_mail: f.contact_mail, ruc: f.ruc, notes: f.notes,
      });
      toast("Licencia guardada");
      await onSaved();
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const limit = (key: "max_users" | "max_doctors" | "max_sedes" | "storage_mb", label: string) => (
    <label style={labelStyle}>{label}
      <input style={fieldStyle} inputMode="numeric" placeholder={`Del plan: ${plan?.[key] ?? "sin límite"}`} value={f[key]} onChange={(e) => set({ [key]: e.target.value.replace(/\D/g, "") } as Partial<typeof f>)} />
    </label>
  );

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={grid(200)}>
        <label style={labelStyle}>Nombre<input style={fieldStyle} value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label style={labelStyle}>Plan
          <select style={fieldStyle} value={f.plan_id} onChange={(e) => set({ plan_id: e.target.value })}>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {PERIOD_LABEL[p.period]}{p.active ? "" : " (inactivo)"}</option>)}
          </select>
        </label>
        <label style={labelStyle}>Vence{noExpiry ? " (permanente)" : ""}<input style={fieldStyle} type="date" disabled={noExpiry} value={noExpiry ? "" : f.expires_on} onChange={(e) => set({ expires_on: e.target.value })} /></label>
        <label style={labelStyle}>Días de gracia<input style={fieldStyle} inputMode="numeric" value={f.grace_days} onChange={(e) => set({ grace_days: e.target.value.replace(/\D/g, "") })} /></label>
        <label style={labelStyle}>Precio pactado (S/)<input style={fieldStyle} inputMode="decimal" placeholder={`Del plan: ${plan?.price_pen ?? "—"}`} value={f.price_pen} onChange={(e) => set({ price_pen: e.target.value.replace(/[^\d.]/g, "") })} /></label>
      </div>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Límites propios <span style={{ ...small, fontWeight: 400 }}>(vacío = los del plan · 0 = sin límite)</span></h3>
        <div style={grid(160)}>
          {limit("max_users", `Usuarios (usa ${c.usage.users})`)}
          {limit("max_doctors", `Doctores (usa ${c.usage.doctors})`)}
          {limit("max_sedes", `Sedes (usa ${c.usage.sedes ?? 0})`)}
          {limit("storage_mb", `Almacenamiento MB (usa ${bytesText(c.usage.storage_bytes)})`)}
        </div>
      </div>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Módulos</h3>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginBottom: 8 }}>
          <input type="checkbox" checked={!f.ownModules} onChange={(e) => set({ ownModules: !e.target.checked, modules: planModules })} /> Usar los módulos del plan
        </label>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {MODULE_OPTIONS.map((m) => (
            <label key={m} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, opacity: f.ownModules ? 1 : 0.6 }}>
              <input type="checkbox" disabled={!f.ownModules} checked={mods.includes(m)} onChange={(e) => set({ modules: e.target.checked ? [...f.modules, m] : f.modules.filter((x) => x !== m) })} /> {m}
            </label>
          ))}
        </div>
        <p style={{ ...small, margin: "6px 0 0" }}>Agenda, Pacientes, Planes de tratamiento, Servicios y Configuración van en todos los planes.</p>
      </div>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Contacto y facturación</h3>
        <div style={grid(200)}>
          <label style={labelStyle}>Contacto<input style={fieldStyle} value={f.contact_name} onChange={(e) => set({ contact_name: e.target.value })} /></label>
          <label style={labelStyle}>Teléfono<input style={fieldStyle} value={f.contact_phone} onChange={(e) => set({ contact_phone: e.target.value })} /></label>
          <label style={labelStyle}>Correo<input style={fieldStyle} type="email" value={f.contact_mail} onChange={(e) => set({ contact_mail: e.target.value })} /></label>
          <label style={labelStyle}>RUC<input style={fieldStyle} inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => set({ ruc: e.target.value.replace(/\D/g, "") })} /></label>
        </div>
      </div>
      <label style={labelStyle}>Notas internas<textarea style={{ ...fieldStyle, height: 70, padding: 10 }} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
      <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="submit" style={btnPrimary(!busy)} disabled={busy}>{busy ? "Guardando…" : "Guardar licencia"}</button></div>
    </form>
  );
}

const METHODS = ["Transferencia", "Yape", "Plin", "Efectivo", "Tarjeta", "Otro"];

function PaymentForm({ c, plans, onSaved }: { c: ClinicRow; plans: Plan[]; onSaved: () => Promise<void> }) {
  const plan = plans.find((p) => p.id === c.license?.plan_id);
  const price = c.license?.price_pen ?? plan?.price_pen ?? null;
  const defMonths = plan?.period === "anual" ? 12 : plan?.period === "mensual" ? 1 : 0;
  const [f, setF] = useState({ paid_on: todayISO(), amount: price != null ? String(price) : "", method: "Transferencia", months: String(defMonths), reference: "", note: "" });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (f.amount.trim() === "") return toast("Escribe el monto");
    setBusy(true);
    try {
      const exp = await api().addPayment(c.id, { ...f, amount: Number(f.amount), months: Number(f.months) || 0 });
      toast(exp ? `Pago registrado. Nuevo vencimiento: ${fdate(exp)}` : "Pago registrado");
      await onSaved();
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Notice tone="info" icon="info">Vencimiento actual: <b>{c.effective?.expires_on ? fdate(c.effective.expires_on) : "no vence"}</b>. Los meses pagados se suman desde esa fecha (o desde hoy, si ya venció) y la licencia queda activa.</Notice>
      <div style={grid(180)}>
        <label style={labelStyle}>Fecha de pago<input style={fieldStyle} type="date" value={f.paid_on} onChange={(e) => set({ paid_on: e.target.value })} /></label>
        <label style={labelStyle}>Monto (S/)<input style={fieldStyle} inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^\d.]/g, "") })} /></label>
        <label style={labelStyle}>Medio<select style={fieldStyle} value={f.method} onChange={(e) => set({ method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label style={labelStyle}>Meses que cubre<input style={fieldStyle} inputMode="numeric" value={f.months} onChange={(e) => set({ months: e.target.value.replace(/\D/g, "") })} /></label>
        <label style={labelStyle}>N.º de operación<input style={fieldStyle} value={f.reference} onChange={(e) => set({ reference: e.target.value })} /></label>
      </div>
      <label style={labelStyle}>Nota<input style={fieldStyle} value={f.note} onChange={(e) => set({ note: e.target.value })} /></label>
      <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="submit" style={btnPrimary(!busy)} disabled={busy}>{busy ? "Registrando…" : "Registrar pago"}</button></div>
    </form>
  );
}

function AccessForm({ c, onSaved }: { c: ClinicRow; onSaved: () => Promise<void> }) {
  const [hosts, setHosts] = useState(c.domains.join("\n"));
  const [busy, setBusy] = useState(false);
  // Los enlaces van al dominio de la clínica (nunca al del panel). Sin dominio todavía no hay a dónde invitar.
  const base = clinicUrl(c);
  const registro = base ? `${base}/intranet/registro` : "";

  async function save() {
    setBusy(true);
    try {
      await api().setDomains(c.id, hosts.split(/[\s,]+/).map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean));
      toast("Dominios guardados");
      await onSaved();
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite(mail: string) {
    if (!base) return toast("Primero registra el dominio de la clínica (abajo, en Dominios propios)");
    const r = await inviteStaff(mail, { clinicId: c.id, origin: base });
    toast({ ok: "Invitación enviada", linked: "Esa persona ya tiene acceso", registered: "Ese correo ya tiene cuenta: que entre con su contraseña (se vincula sola)", limit: "Demasiados correos seguidos. Prueba en unos minutos", notauth: "El correo del proyecto no permite enviar a ese destinatario (configura el SMTP propio)", fail: "No se pudo enviar. Usa el mensaje para copiar" }[r]);
  }
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast("Copiado"));
  const invite = !base ? "" : `Hola, ya está listo DentAssist para ${c.name}. Crea tu cuenta en ${registro} con el correo ${c.admins[0]?.mail ?? ""}. Al confirmar el correo entrarás como administrador.`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Administradores</h3>
        {c.admins.length === 0 && <p style={small}>Sin administradores activos.</p>}
        {c.admins.map((a) => (
          <div key={a.mail} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, padding: "6px 0" }}>
            <Icon name={a.linked ? "circle-check" : "clock"} size={18} style={{ color: a.linked ? "var(--success-fg)" : "var(--warning-fg)" }} />
            <span style={{ flex: 1 }}><b>{a.nom}</b> · {a.mail}</span>
            <span style={small}>{a.linked ? "Ya entró" : "Aún no crea su cuenta"}</span>
            {!a.linked && <button type="button" style={btnSm()} onClick={() => void sendInvite(a.mail)}>Enviar invitación</button>}
          </div>
        ))}
        <div style={{ ...card, background: "var(--muted)", boxShadow: "none", fontSize: 13, marginTop: 8 }}>
          {!base ? <p style={{ margin: 0 }}>Registra primero el dominio de la clínica (abajo) para generar el enlace de acceso.</p> : <>
          <p style={{ margin: "0 0 8px" }}>Mensaje para el administrador:</p>
          <p style={{ margin: "0 0 10px", fontStyle: "italic" }}>{invite}</p>
          <button type="button" style={btnSm()} onClick={() => copy(invite)}>Copiar mensaje</button></>}
        </div>
      </div>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Dominios propios</h3>
        <p style={{ ...small, margin: "0 0 8px" }}>
          Uno por línea (ej. <code>www.clinicasonrisa.pe</code>). {MULTI_TENANT ? <>Siempre funciona también <code>{c.slug}.{PLATFORM_DOMAIN}</code>. </> : null}
          Cada dominio debe agregarse también en el proyecto de Vercel y apuntar su DNS a Vercel.
        </p>
        <textarea style={{ ...fieldStyle, height: 90, padding: 10, fontFamily: "monospace" }} value={hosts} onChange={(e) => setHosts(e.target.value)} aria-label="Dominios propios" />
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}><button type="button" style={btnPrimary(!busy)} disabled={busy} onClick={() => void save()}>Guardar dominios</button></div>
      </div>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = { alta: "Alta del consultorio", licencia: "Cambio de licencia", pago: "Pago registrado", suspendida: "Suspendido", reactivada: "Reactivado", dominios: "Dominios" };

function History({ clinicId }: { clinicId: string }) {
  const [h, setH] = useState<{ payments: Payment[]; log: LogEntry[] } | null>(null);
  useEffect(() => { api().history(clinicId).then(setH).catch((e) => toast((e as Error).message)); }, [clinicId]);
  if (!h) return <p style={small}>Cargando…</p>;
  const total = h.payments.reduce((s, p) => s + Number(p.amount), 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Pagos · total {money(total)}</h3>
        {h.payments.length === 0 ? <p style={small}>Sin pagos registrados.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--ink-500)" }}><th>Fecha</th><th>Monto</th><th>Medio</th><th>Meses</th><th>Operación</th><th>Vence después</th></tr></thead>
              <tbody>
                {h.payments.map((p) => (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ padding: "6px 4px" }}>{fdate(p.paid_on)}</td><td>{money(p.amount)}</td><td>{p.method}</td><td>{p.months || "—"}</td><td>{p.reference || "—"}</td><td>{fdate(p.expires_after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div>
        <h3 style={{ ...h2, fontSize: 14 }}>Bitácora</h3>
        {h.log.map((g, i) => (
          <div key={i} style={{ fontSize: 13, padding: "6px 0", borderTop: i ? "1px solid var(--line)" : 0 }}>
            <b>{ACTION_LABEL[g.action] ?? g.action}</b> · {new Date(g.at).toLocaleString("es-PE")}{g.by ? ` · ${g.by}` : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────── Planes ─────────
const emptyPlan = (): Plan => ({ id: "", name: "", period: "mensual", price_pen: null, max_users: null, max_doctors: null, max_sedes: null, storage_mb: null, modules: [...MODULE_OPTIONS], active: true, sort: 99 });

function PlansTab({ plans, onSaved }: { plans: Plan[]; onSaved: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ ...small, margin: 0 }}>Los cambios de un plan se aplican de inmediato a todos los consultorios que lo usan (salvo los límites propios de cada uno). Para un cliente con condiciones especiales usa «Personalizado» y ajusta sus límites en su licencia.</p>
      <div style={grid(340)}>
        {plans.map((p) => <PlanCard key={p.id} plan={p} onSaved={onSaved} />)}
        {adding ? <PlanCard plan={emptyPlan()} isNew onSaved={async () => { await onSaved(); setAdding(false); }} onCancel={() => setAdding(false)} /> : (
          <button type="button" style={{ ...card, cursor: "pointer", border: 0, fontFamily: "inherit", color: "var(--brand-text)", fontWeight: 700, minHeight: 120, alignSelf: "start" }} onClick={() => setAdding(true)}>+ Nuevo plan</button>
        )}
      </div>
    </div>
  );
}

function PlanCard({ plan, isNew, onSaved, onCancel }: { plan: Plan; isNew?: boolean; onSaved: () => Promise<void>; onCancel?: () => void }) {
  const [f, setF] = useState(plan);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Plan>) => setF((x) => ({ ...x, ...patch }));
  const num = (k: "max_users" | "max_doctors" | "max_sedes" | "storage_mb", label: string) => (
    <label style={labelStyle}>{label}<input style={fieldStyle} inputMode="numeric" placeholder="Sin límite" value={numStr(f[k])} onChange={(e) => set({ [k]: e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "")) || null } as Partial<Plan>)} /></label>
  );
  async function save() {
    if (isNew && !/^[a-z0-9-]{2,30}$/.test(f.id)) return toast("Identificador del plan: letras minúsculas, números o guiones");
    if (f.name.trim().length < 2) return toast("Escribe el nombre del plan");
    setBusy(true);
    try { await platformApi(getClient()).savePlan(f); toast("Plan guardado"); await onSaved(); } catch (x) { toast((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <b style={{ flex: 1, fontSize: 16 }}>{isNew ? "Nuevo plan" : f.name}</b>
        {!isNew && <span style={small}>{plan.clinics ?? 0} consultorio(s)</span>}
      </div>
      <div style={grid(130)}>
        {isNew && <label style={labelStyle}>Identificador<input style={fieldStyle} value={f.id} onChange={(e) => set({ id: slugify(e.target.value).slice(0, 30) })} /></label>}
        <label style={labelStyle}>Nombre<input style={fieldStyle} value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label style={labelStyle}>Cobro<select style={fieldStyle} value={f.period} onChange={(e) => set({ period: e.target.value as Period })}>{(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}</select></label>
        <label style={labelStyle}>Precio (S/)<input style={fieldStyle} inputMode="decimal" value={numStr(f.price_pen)} onChange={(e) => set({ price_pen: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d.]/g, "")) })} /></label>
        {num("max_users", "Usuarios")}
        {num("max_doctors", "Doctores")}
        {num("max_sedes", "Sedes")}
        {num("storage_mb", "Almacenam. MB")}
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {MODULE_OPTIONS.map((m) => (
          <label key={m} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={f.modules.includes(m)} onChange={(e) => set({ modules: e.target.checked ? [...f.modules, m] : f.modules.filter((x) => x !== m) })} /> {m}
          </label>
        ))}
      </div>
      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Disponible para nuevas altas</label>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        {onCancel && <button type="button" style={btnSm()} onClick={onCancel}>Cancelar</button>}
        <button type="button" style={btnSm({ background: "var(--grad-btn)", color: "#fff", boxShadow: "none" })} disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar plan"}</button>
      </div>
    </div>
  );
}
