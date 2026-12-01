import type { Role } from "./mod";

/** De mayor a menor alcance: el primero que tenga un usuario es su perfil principal (el que usa la base de datos para sus permisos). */
export const ROLE_ORDER: readonly Role[] = ["Administrador", "Doctor", "Asistente", "Contable"];

type WithRoles = { rol: Role; roles?: Role[] } | null | undefined;

/** Todos los perfiles de un usuario (el principal y los adicionales), en orden de alcance. */
export const rolesOf = (u: WithRoles): Role[] => (u ? ROLE_ORDER.filter((r) => r === u.rol || !!u.roles?.includes(r)) : []);
export const hasRole = (u: WithRoles, r: Role) => rolesOf(u).includes(r);
export const normalizeRoles = (roles: readonly Role[]): Role[] => ROLE_ORDER.filter((r) => roles.includes(r));
/** Perfil principal de un conjunto de perfiles: el de más alcance. */
export const principalRole = (roles: readonly Role[]): Role => ROLE_ORDER.find((r) => roles.includes(r)) ?? "Asistente";
/** Solo lectura únicamente si Contable es su único perfil. */
export const isReadOnlyUser = (u: WithRoles) => { const r = rolesOf(u); return r.length === 1 && r[0] === "Contable"; };
export const rolesLabel = (u: WithRoles) => rolesOf(u).join(" + ");
