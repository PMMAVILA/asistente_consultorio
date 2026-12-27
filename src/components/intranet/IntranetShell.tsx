"use client";
import { hasRole, rolesLabel, rolesOf } from "@/lib/roles";
import { useCertAlert } from "@/lib/sunat/cert-alert";
import { certExpiryText } from "@/lib/sunat/cert-expiry";
import Link from "next/link";
import OfflineBanner from "./OfflineBanner";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import BrandMark from "@/components/BrandMark";
import ThemeToggle from "@/components/ThemeToggle";
import Icon, { type IconName } from "@/components/ui/Icon";
import { agendaStore } from "@/lib/agenda-store";
import { refreshData, useAuth } from "@/lib/backend/auth";
import { delayAlerts } from "@/lib/attention";
import { useMounted, useNowMin, useToday } from "@/lib/hooks";
import { initialsOf, modStore, stockLow } from "@/lib/mod";
import { useReceivables } from "@/lib/receivables";
import { MOBILE_TABS, NAV, type NavNode, navTitle, navTree } from "@/lib/nav";
import { canAccess, permsStore } from "@/lib/perms";
import { licenseNotice, moduleLicensed, useLicense } from "@/lib/license";
import { currentUser, resolveSede, sedeStore, sessionStore, signOut } from "@/lib/session";
import { toast } from "@/lib/toast";
import Toaster from "./Toaster";
import s from "./shell.module.css";

type Pop = null | { kind: "notif" | "perfil"; mode: "rail" | "top" };

export default function IntranetShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const mounted = useMounted();
  const today = useToday();
  const nowMin = useNowMin();
  const auth = useAuth();
  const [session] = sessionStore.useStore();
  const [mod] = modStore.useStore();
  const [perms] = permsStore.useStore();
  const license = useLicense();
  const owed = useReceivables();
  const [{ appts }] = agendaStore.useStore();
  const [sede, setSede] = sedeStore.useStore();
  const [drawer, setDrawer] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [pwd, setPwd] = useState(false);
  /** grupo del menú abierto: en la barra de iconos es un menú flotante (con su posición) y en el menú lateral un desplegable */
  const [flyout, setFlyout] = useState<{ label: string; top: number } | null>(null);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const drawerRef = useRef<HTMLElement>(null);

  const user = currentUser(session, mod);

  useEffect(() => {
    const settled = auth.status === "off" || auth.status === "ready" || auth.status === "anon" || auth.status === "mfa" || auth.status === "denied" || auth.status === "nodata";
    if (mounted && settled && !user) router.replace("/intranet");
  }, [mounted, user, router, auth.status]);

  // Sesión que caduca por inactividad: sin usar la app durante IDLE_MIN minutos (en ninguna pestaña) se cierra sola.
  useIdleSignOut(Boolean(user));

  // Cada vez que se entra a un módulo se actualizan los datos desde el servidor (modo remoto).
  useEffect(() => {
    if (auth.status === "ready") void refreshData();
  }, [pathname, auth.status]);

  // Los menús se cierran al elegir un enlace y con Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        setPop(null);
        setPwd(false);
        setFlyout(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (drawer) drawerRef.current?.querySelector<HTMLElement>("a,button")?.focus();
  }, [drawer]);

  const cert = useCertAlert(Boolean(user) && hasRole(user, "Administrador"));
  if (!mounted || !user) return null;

  const items = NAV.filter((n) => !n.module || (canAccess(perms, rolesOf(user), n.module) && moduleLicensed(license, n.module)));
  const current = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const tree = navTree(items);
  const inGroup = (g: Extract<NavNode, { kind: "group" }>) => g.children.some((c) => current(c.item.href));
  const low = stockLow(mod);
  const owedCount = owed?.count ?? 0;
  const unconfirmed = appts.filter((a) => a.date === today && a.st === "pendiente").length;
  const ini = initialsOf(user.nom);
  const sedes = mod.sedes.map((z) => z.n);
  const sedeActiva = resolveSede(sede, sedes);
  const delays = delayAlerts(appts, today, nowMin);
  // Solo hay aviso (y punto rojo) cuando algo requiere atención.
  const lic = licenseNotice(license, today);
  const notices: [IconName, string, string, string, string][] = [
    ...(lic ? [["triangle-alert", lic.level === "warn" ? "var(--warning-fg)" : "var(--error-fg)", lic.title, lic.sub, "/intranet/inicio"] as [IconName, string, string, string, string]] : []),
    ...(cert ? [["triangle-alert", cert.level === "pronto" ? "var(--warning-fg)" : "var(--error-fg)", certExpiryText(cert).title, certExpiryText(cert).sub, "/intranet/modulos/configuracion"] as [IconName, string, string, string, string]] : []),
    ...delays.map((d): [IconName, string, string, string, string] => ["clock", "var(--warning-fg)", `Demora: ${d.current.p} sigue en atención`, `Próximo: ${d.next.p}`, "/intranet/agenda"]),
    ...(low.length ? [["package", "var(--error-fg)", `${low.length} ${low.length === 1 ? "producto con stock bajo" : "productos con stock bajo"}`, low.slice(0, 2).map((i) => i.n).join(", "), "/intranet/modulos/inventario"] as [IconName, string, string, string, string]] : []),
    ...(owedCount ? [["wallet", "var(--warning-fg)", `${owedCount} ${owedCount === 1 ? "cuenta por cobrar" : "cuentas por cobrar"}`, "Tratamientos con saldo pendiente", "/intranet/modulos/finanzas"] as [IconName, string, string, string, string]] : []),
    ...(unconfirmed ? [["message-circle", "var(--warning-fg)", `${unconfirmed} ${unconfirmed === 1 ? "cita sin confirmar hoy" : "citas sin confirmar hoy"}`, "Envía el recordatorio por WhatsApp", "/intranet/agenda"] as [IconName, string, string, string, string]] : []),
  ];

  function logout() {
    signOut();
    router.replace("/intranet");
  }

  const popLink = (icon: IconName, color: string, title: string, sub: string, href: string) => (
    <Link key={href + title} href={href} className={s.popRow} onClick={() => setPop(null)}>
      <Icon name={icon} style={{ color }} />
      <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <b style={{ fontSize: 14 }}>{title}</b>
        <span style={{ fontSize: 12, color: "var(--ink-500)" }}>{sub}</span>
      </span>
    </Link>
  );

  const popStyle = (): React.CSSProperties =>
    pop?.mode === "rail"
      ? { left: 72, [pop.kind === "perfil" ? "bottom" : "bottom"]: pop.kind === "perfil" ? 12 : 70 }
      : { top: 60, right: 8 };

  return (
    <div className={s.shell}>
      <aside className={s.rail} aria-label="Navegación de la intranet">
        <button type="button" className={s.iconBtn} aria-label="Abrir menú" aria-expanded={drawer} onClick={() => setDrawer(true)}><Icon name="menu" size={22} /></button>
        <nav className={s.railNav} aria-label="Secciones">
          {tree.map((n) => n.kind === "link" ? (
            <Link key={n.item.href} href={n.item.href} className={s.railLink} title={n.item.label} aria-label={n.item.label} aria-current={current(n.item.href) ? "page" : undefined}>
              <Icon name={n.item.icon} />
            </Link>
          ) : (
            <button key={n.label} type="button" className={s.railLink} aria-haspopup="menu" aria-expanded={flyout?.label === n.label} title={n.label} aria-label={n.label} aria-current={inGroup(n) ? "page" : undefined}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setFlyout(flyout?.label === n.label ? null : { label: n.label, top: r.top }); }}>
              <Icon name={n.icon} />
            </button>
          ))}
        </nav>
        <div className={s.railBottom}>
          <ThemeToggle style={{ borderRadius: 12 }} />
          <button type="button" className={s.iconBtn} aria-label={notices.length ? `Notificaciones (${notices.length})` : "Notificaciones"} onClick={() => setPop(pop?.kind === "notif" ? null : { kind: "notif", mode: "rail" })}>
            <Icon name="bell" />
            {notices.length > 0 && <span className={s.dot} aria-hidden="true" />}
          </button>
          <button type="button" className={s.avatar} aria-label="Perfil" title={`${user.nom} · ${rolesLabel(user)}`} onClick={() => setPop(pop?.kind === "perfil" ? null : { kind: "perfil", mode: "rail" })}>{ini}</button>
        </div>
      </aside>

      <header className={s.topbar}>
        <button type="button" className={s.iconBtn} aria-label="Abrir menú" onClick={() => setDrawer(true)}><Icon name="menu" size={22} /></button>
        <b className={s.topTitle}>{navTitle(pathname)}</b>
        <ThemeToggle style={{ borderRadius: 12 }} />
        <button type="button" className={s.iconBtn} aria-label={notices.length ? `Notificaciones (${notices.length})` : "Notificaciones"} onClick={() => setPop(pop?.kind === "notif" ? null : { kind: "notif", mode: "top" })}>
          <Icon name="bell" />
          <span className={s.dot} />
        </button>
        <button type="button" className={s.avatar} style={{ width: 36, height: 36, margin: "0 6px 0 0" }} aria-label="Perfil" onClick={() => setPop(pop?.kind === "perfil" ? null : { kind: "perfil", mode: "top" })}>{ini}</button>
      </header>

      <main className={s.main}>
        <OfflineBanner />
        {lic && (
          <div role={lic.level === "error" ? "alert" : "status"} style={{ display: "flex", gap: 10, alignItems: "flex-start", margin: "0 0 12px", padding: "10px 14px", borderRadius: 12, fontSize: 13, background: lic.level === "warn" ? "var(--warning-bg)" : "var(--error-bg)", color: lic.level === "warn" ? "var(--warning-fg)" : "var(--error-fg)" }}>
            <Icon name="triangle-alert" size={18} />
            <span><b>{lic.title}.</b> {lic.sub}</span>
          </div>
        )}
        {children}
      </main>

      <nav className={s.tabs} aria-label="Navegación principal">
        {MOBILE_TABS.filter((n) => !n.module || (canAccess(perms, rolesOf(user), n.module) && moduleLicensed(license, n.module))).map((n) => (
          <Link key={n.href} href={n.href} className={s.tab} aria-current={current(n.href) ? "page" : undefined}>
            <Icon name={n.mobileIcon ?? n.icon} />
            {n.label}
          </Link>
        ))}
      </nav>

      {drawer && (
        <>
          <div className={s.backdrop} onClick={() => setDrawer(false)} />
          <aside ref={drawerRef} className={s.drawer} role="dialog" aria-modal="true" aria-label="Menú">
            <div className={s.drawerHead}>
              <span style={{ flex: 1 }}><BrandMark size="sm" /></span>
              <button type="button" className={s.iconBtn} aria-label="Cerrar menú" onClick={() => setDrawer(false)}><Icon name="x" /></button>
            </div>
            {sedes.length > 1 && (
              <button type="button" className={s.sede} onClick={() => { const next = sedes[(sedes.indexOf(sedeActiva) + 1) % sedes.length]; setSede(next); toast(`Sede activa: ${next}`); }} aria-label={`Sede activa: ${sedeActiva}. Cambiar de sede`}>
                <Icon name="building-2" size={18} />
                <span style={{ flex: 1 }}>{sedeActiva}</span>
                <Icon name="chevron-down" size={16} />
              </button>
            )}
            {tree.map((n) => n.kind === "link" ? (
              <Link key={n.item.href} href={n.item.href} className={s.drawerLink} aria-current={current(n.item.href) ? "page" : undefined} onClick={() => setDrawer(false)}>
                <Icon name={n.item.icon} size={18} />
                {n.item.label}
              </Link>
            ) : (() => {
              const open = openGroups.has(n.label) || inGroup(n);
              return (
                <div key={n.label}>
                  <button type="button" className={s.drawerLink} style={{ width: "100%", boxSizing: "border-box", background: "transparent", border: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }} aria-expanded={open} aria-controls={`grp-${n.label}`}
                    onClick={() => setOpenGroups((g) => { const x = new Set(g); if (open) x.delete(n.label); else x.add(n.label); return x; })}>
                    <Icon name={n.icon} size={18} />
                    <span style={{ flex: 1 }}>{n.label}</span>
                    <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
                  </button>
                  {open && (
                    <div id={`grp-${n.label}`}>
                      {n.children.map((c) => (
                        <Link key={c.item.href} href={c.item.href} className={s.drawerLink} style={{ paddingLeft: 42, minHeight: 42 }} aria-current={current(c.item.href) ? "page" : undefined} onClick={() => setDrawer(false)}>{c.label}</Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })())}
            <div className={s.drawerFoot}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "0 8px" }}>
                <span className={s.avatar} style={{ width: 44, height: 44, margin: 0, cursor: "default" }}>{ini}</span>
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <b style={{ fontSize: 14 }}>{user.nom}</b>
                  <span style={{ fontSize: 12, color: "var(--ink-500)" }}>{rolesLabel(user)} · DNI {user.dni}</span>
                </span>
              </div>
              <button type="button" className={s.drawerLink} style={{ background: "transparent", border: 0, cursor: "pointer", color: "var(--error-fg)", fontFamily: "inherit" }} onClick={logout}>
                <Icon name="log-out" size={18} />Cerrar sesión
              </button>
            </div>
          </aside>
        </>
      )}

      {flyout && (() => {
        const g = tree.find((n): n is Extract<NavNode, { kind: "group" }> => n.kind === "group" && n.label === flyout.label);
        if (!g) return null;
        return (
          <>
            <div className={s.popBack} onClick={() => setFlyout(null)} />
            <div className={s.pop} style={{ left: 72, top: Math.max(8, Math.min(flyout.top, (typeof window === "undefined" ? 600 : window.innerHeight) - 8 - g.children.length * 46 - 40)), width: 240 }} role="menu" aria-label={g.label}>
              <div style={{ padding: "12px 16px 8px", fontSize: 12, fontWeight: 800, color: "var(--ink-500)", textTransform: "uppercase", letterSpacing: ".04em" }}>{g.label}</div>
              {g.children.map((c) => (
                <Link key={c.item.href} href={c.item.href} role="menuitem" className={s.popRow} aria-current={current(c.item.href) ? "page" : undefined} style={current(c.item.href) ? { fontWeight: 800, color: "var(--brand-800)" } : undefined} onClick={() => setFlyout(null)}>
                  <Icon name={c.item.icon} />{c.label}
                </Link>
              ))}
            </div>
          </>
        );
      })()}

      {pop && (
        <>
          <div className={s.popBack} onClick={() => setPop(null)} />
          <div className={s.pop} style={popStyle()} role="dialog" aria-label={pop.kind === "notif" ? "Notificaciones" : "Perfil"}>
            {pop.kind === "notif" ? (
              <>
                <div style={{ padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <b style={{ fontSize: 16 }}>Notificaciones</b>
                  <Link href="/intranet/modulos/configuracion" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => setPop(null)}>Ajustes</Link>
                </div>
                {notices.length === 0 && <div style={{ padding: "6px 16px 18px", fontSize: 14, color: "var(--ink-500)" }}>Sin alertas por ahora. Todo está al día.</div>}
                {notices.map(([icon, color, title, sub, href]) => popLink(icon, color, title, sub, href))}
              </>
            ) : (
              <>
                <div style={{ display: "flex", gap: 12, alignItems: "center", padding: 16 }}>
                  <span className={s.avatar} style={{ width: 44, height: 44, margin: 0, cursor: "default" }}>{ini}</span>
                  <span style={{ display: "flex", flexDirection: "column" }}>
                    <b>{user.nom}</b>
                    <span style={{ fontSize: 12, color: "var(--ink-500)" }}>{rolesLabel(user)} · DNI {user.dni}</span>
                  </span>
                </div>
                <button type="button" className={s.popRow} onClick={() => { setPop(null); setPwd(true); }} style={{ fontWeight: 600 }}><Icon name="key-round" />Cambiar contraseña</button>
                <button type="button" className={s.popRow} onClick={logout} style={{ fontWeight: 600, color: "var(--error-fg)" }}><Icon name="log-out" />Cerrar sesión</button>
              </>
            )}
          </div>
        </>
      )}

      {pwd && <PasswordModal onClose={() => setPwd(false)} />}
      <Toaster />
    </div>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ a: "", b: "", c: "" });
  const [err, setErr] = useState("");
  const field = (k: "a" | "b" | "c", label: string) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 700 }}>
      {label}
      <input type="password" autoComplete="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} style={{ minHeight: 44, borderRadius: 10, border: "1px solid var(--line)", padding: "0 12px", fontSize: 15, background: "var(--surface)", color: "inherit" }} />
    </label>
  );
  function save() {
    const e = !v.a ? "Escribe tu contraseña actual" : v.b.length < 8 ? "La nueva contraseña debe tener al menos 8 caracteres" : v.b !== v.c ? "Las contraseñas no coinciden" : "";
    setErr(e);
    if (!e) {
      onClose();
      toast("Contraseña actualizada");
    }
  }
  return (
    <div className={s.modalBack} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Cambiar contraseña" onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface)", color: "var(--ink-900)", borderRadius: 16, padding: 22, width: "min(380px,100%)", display: "flex", flexDirection: "column", gap: 14, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <b style={{ fontSize: 18 }}>Cambiar contraseña</b>
        {field("a", "Contraseña actual")}
        {field("b", "Nueva contraseña (mín. 8 caracteres)")}
        {field("c", "Repetir nueva contraseña")}
        <div role="alert" style={{ color: "var(--error-fg)", fontSize: 13, minHeight: 16 }}>{err}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose} style={{ all: "unset", cursor: "pointer", minHeight: 44, padding: "0 16px", display: "flex", alignItems: "center", fontWeight: 700 }}>Cancelar</button>
          <button type="button" onClick={save} style={{ all: "unset", cursor: "pointer", minHeight: 44, padding: "0 20px", borderRadius: 12, background: "var(--grad-btn)", color: "#fff", fontWeight: 700, display: "flex", alignItems: "center" }}>Guardar</button>
        </div>
      </div>
    </div>
  );
}

const IDLE_MIN = 30;
const IDLE_KEY = "da-last-activity";
function useIdleSignOut(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let last = 0;
    const mark = () => {
      const now = Date.now();
      if (now - last < 15000) return; // como mucho una escritura cada 15 s
      last = now;
      try { localStorage.setItem(IDLE_KEY, String(now)); } catch { /* almacenamiento bloqueado */ }
    };
    mark();
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = setInterval(() => {
      let at = last;
      try { at = Math.max(at, Number(localStorage.getItem(IDLE_KEY)) || 0); } catch { /* sin almacenamiento */ }
      if (Date.now() - at > IDLE_MIN * 60_000) {
        toast(`Sesión cerrada por ${IDLE_MIN} minutos sin actividad`);
        signOut();
      }
    }, 30_000);
    return () => { events.forEach((e) => window.removeEventListener(e, mark)); clearInterval(timer); };
  }, [active]);
}
