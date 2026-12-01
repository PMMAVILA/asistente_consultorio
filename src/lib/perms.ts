"use client";
import type { Role } from "./mod";
import { CONTABLE_MODULES } from "./readonly";
import { defineStore } from "./store";

/** Matriz de permisos por módulo: [nombre, Administrador, Doctor, Asistente]. El administrador siempre tiene acceso total. */
/** La 5.ª columna es el perfil Contable (solo lectura); si falta, se usa el valor por defecto. */
export type PermRow = [string, 0 | 1, 0 | 1, 0 | 1, (0 | 1)?];

export const seedPerms = (): PermRow[] => [
  ["Agenda", 1, 1, 1, 0],
  ["Pacientes", 1, 1, 1, 0],
  ["Planes de tratamiento", 1, 1, 0, 0],
  ["Inventario", 1, 0, 1, 1],
  ["Finanzas", 1, 0, 0, 1],
  ["Servicios", 1, 0, 1, 0],
  ["Mensajes y campañas", 1, 0, 1, 0],
  ["Reportes", 1, 0, 0, 1],
  ["Configuración", 1, 0, 0, 0],
];

export const permsStore = defineStore<PermRow[]>("da-perms-v1", seedPerms, { remote: { name: "perms", empty: seedPerms } });

const COL: Record<Exclude<Role, "Contable">, 1 | 2 | 3> = { Administrador: 1, Doctor: 2, Asistente: 3 };

/** Acceso a un módulo: con varios perfiles se suman los accesos de todos. */
export function canAccess(perms: PermRow[], roleOrRoles: Role | readonly Role[] | undefined, module: string): boolean {
  const roles = Array.isArray(roleOrRoles) ? (roleOrRoles as readonly Role[]) : roleOrRoles ? [roleOrRoles as Role] : [];
  return roles.some((r) => canAccessOne(perms, r, module));
}

function canAccessOne(perms: PermRow[], role: Role | undefined, module: string): boolean {
  if (!role) return false;
  if (role === "Administrador") return true;
  if (role === "Contable") {
    if (module === "Configuración") return false;
    const v = perms.find((r) => r[0] === module)?.[4];
    return v === undefined ? (CONTABLE_MODULES as readonly string[]).includes(module) : v === 1;
  }
  const row = perms.find((r) => r[0] === module);
  return !!row && row[COL[role]] === 1;
}
