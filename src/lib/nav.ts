import type { IconName } from "@/components/ui/Icon";

export interface NavItem { label: string; href: string; icon: IconName; mobileIcon?: IconName; module?: string }

const M = "/intranet/modulos/";

/** Secciones de la intranet. `module` enlaza con la matriz de permisos (Inicio siempre visible). */
export const NAV: NavItem[] = [
  { label: "Inicio", href: "/intranet/inicio", icon: "layout-dashboard", mobileIcon: "house" },
  { label: "Agenda", href: "/intranet/agenda", icon: "calendar-days", module: "Agenda" },
  { label: "Pacientes", href: "/intranet/pacientes", icon: "users", module: "Pacientes" },
  { label: "Planes de tratamiento", href: M + "planes", icon: "clipboard-list", module: "Planes de tratamiento" },
  { label: "Proformas", href: M + "proformas", icon: "file-text", module: "Planes de tratamiento" },
  { label: "Inventario", href: M + "inventario", icon: "package", module: "Inventario" },
  { label: "Kardex", href: M + "kardex", icon: "clipboard-list", module: "Inventario" },
  { label: "Finanzas", href: M + "finanzas", icon: "wallet", module: "Finanzas" },
  { label: "Egresos", href: M + "egresos", icon: "receipt", module: "Finanzas" },
  { label: "Servicios", href: M + "servicios", icon: "stethoscope", module: "Servicios" },
  { label: "Mensajes y campañas", href: M + "mensajes", icon: "message-circle", module: "Mensajes y campañas" },
  { label: "Reportes", href: M + "reportes", icon: "chart-column", module: "Reportes" },
  { label: "Configuración", href: M + "configuracion", icon: "settings", module: "Configuración" },
];

/** Opciones relacionadas que el menú muestra como un desplegable. `items` son enlaces de NAV con el nombre corto que llevan dentro del grupo. */
export const NAV_GROUPS: { label: string; icon: IconName; items: [href: string, label: string][] }[] = [
  { label: "Tratamientos", icon: "clipboard-list", items: [[M + "planes", "Planes de tratamiento"], [M + "proformas", "Proformas"]] },
  { label: "Inventario", icon: "package", items: [[M + "inventario", "Existencias"], [M + "kardex", "Kardex"]] },
  { label: "Finanzas", icon: "wallet", items: [[M + "finanzas", "Ingresos"], [M + "egresos", "Egresos"]] },
];

export type NavNode = { kind: "link"; item: NavItem } | { kind: "group"; label: string; icon: IconName; children: { item: NavItem; label: string }[] };

/**
 * Árbol del menú a partir de las secciones a las que el usuario tiene acceso: cada grupo aparece donde estaba su primera opción
 * y solo con las opciones permitidas (si no tiene ninguna, el grupo no aparece).
 */
export function navTree(items: NavItem[]): NavNode[] {
  const out: NavNode[] = [];
  const placed = new Set<string>();
  for (const n of items) {
    if (placed.has(n.href)) continue;
    const g = NAV_GROUPS.find((x) => x.items.some(([h]) => h === n.href));
    if (!g) { out.push({ kind: "link", item: n }); continue; }
    const children = g.items.flatMap(([href, label]) => { const item = items.find((i) => i.href === href); return item ? [{ item, label }] : []; });
    children.forEach((c) => placed.add(c.item.href));
    out.push({ kind: "group", label: g.label, icon: g.icon, children });
  }
  return out;
}

export const MOBILE_TABS = [NAV[0], NAV[1], NAV[2]];

export function navTitle(pathname: string): string {
  const hit = NAV.find((n) => pathname === n.href || pathname.startsWith(n.href + "/"));
  if (hit) return hit.label;
  if (pathname.startsWith("/intranet/configuracion")) return "Configuración";
  return "DentAssist";
}
