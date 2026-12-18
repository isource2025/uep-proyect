/**
 * Configuración centralizada de Roles de Usuario en UEP.
 * Permite agregar nuevos roles, modificar descripciones, estilos visuales y permisos.
 */

export interface UserRoleConfig {
  id: string;
  name: string;
  shortCode: string;
  description: string;
  badgeClasses: string;
  isAdmin?: boolean;
  isHospital?: boolean;
  isAuditor?: boolean;
}

export const USER_ROLES: Record<string, UserRoleConfig> = {
  "1": {
    id: "1",
    name: "Administrador General",
    shortCode: "ADMIN",
    description: "Acceso total a todos los módulos, gestión de operadores, liquidaciones y consolidaciones.",
    badgeClasses: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25",
    isAdmin: true,
  },
  "2": {
    id: "2",
    name: "Auditor / Contable",
    shortCode: "AUDITOR",
    description: "Perfil de solo lectura en liquidaciones con descarga de reportes y acceso a consolidación mensual.",
    badgeClasses: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25",
    isAuditor: true,
  },
  "3": {
    id: "3",
    name: "Liquidador",
    shortCode: "LIQUIDADOR",
    description: "Operador liquidador de la Unidad Ejecutora Provincial. Genera liquidaciones y administra débitos.",
    badgeClasses: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  },
  "4": {
    id: "4",
    name: "Hospital / CAPS",
    shortCode: "HOSPITAL",
    description: "Director o administrador de efector sanitario. Realiza distribución de fondos asignados.",
    badgeClasses: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25",
    isHospital: true,
  },
};

/**
 * Convierte un string de roles separados por coma (ej. "1,4") en un array de IDs limpios.
 * Soporta tanto IDs numéricos ("1", "2", "3", "4") como alias textuales ("ADMIN", "AUDITOR", "LIQUIDADOR", "HOSPITAL").
 */
export function parseUserRoleIds(rolesStr?: string | null): string[] {
  if (!rolesStr) return [];
  return String(rolesStr)
    .split(",")
    .map((r) => {
      const clean = r.trim();
      if (!clean) return "";
      if (USER_ROLES[clean]) return clean;
      const upper = clean.toUpperCase();
      if (upper.includes("ADMIN")) return "1";
      if (upper.includes("AUDITOR") || upper.includes("CONTABLE")) return "2";
      if (upper.includes("LIQUIDADOR")) return "3";
      if (upper.includes("HOSPITAL") || upper.includes("CAPS")) return "4";
      return clean;
    })
    .filter(Boolean);
}

/**
 * Obtiene la configuración de un rol por su ID numérico o string.
 */
export function getUserRoleConfig(roleId: string | number): UserRoleConfig {
  const idStr = String(roleId).trim();
  return (
    USER_ROLES[idStr] || {
      id: idStr,
      name: `Rol #${idStr}`,
      shortCode: `ROL-${idStr}`,
      description: "Rol configurable del sistema",
      badgeClasses: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/25",
    }
  );
}

/**
 * Obtiene las clases Tailwind para el badge de un rol.
 */
export function getUserRoleBadge(roleId: string | number): string {
  return getUserRoleConfig(roleId).badgeClasses;
}

/**
 * Determina si el usuario tiene privilegios de Administrador.
 */
export function isUserAdmin(rolesStr?: string | null): boolean {
  const roleIds = parseUserRoleIds(rolesStr);
  return roleIds.some((id) => USER_ROLES[id]?.isAdmin);
}

/**
 * Determina si el usuario pertenece al Portal de Hospital.
 */
export function isUserHospital(rolesStr?: string | null, hospitalId?: number | null): boolean {
  if (hospitalId && hospitalId > 0) return true;
  const roleIds = parseUserRoleIds(rolesStr);
  return roleIds.some((id) => USER_ROLES[id]?.isHospital);
}

/**
 * Determina si el usuario es únicamente Auditor / Contable (solo lectura en liquidaciones,
 * con acceso a descarga de reportes y consolidación mensual).
 */
export function isUserReadOnlyAuditor(rolesStr?: string | null): boolean {
  const roleIds = parseUserRoleIds(rolesStr);
  return !isUserAdmin(rolesStr) && !roleIds.includes("3") && roleIds.includes("2");
}

/**
 * Determina si el usuario es operador de Sede Central UEP (Admin, Liquidador o Auditor / Contable).
 */
export function isUserUepOperator(rolesStr?: string | null): boolean {
  const roleIds = parseUserRoleIds(rolesStr);
  return isUserAdmin(rolesStr) || roleIds.includes("3") || roleIds.includes("2");
}
