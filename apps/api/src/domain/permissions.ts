import { PERMISSIONS, type Permission } from '@tano/shared';

const VALID_PERMISSIONS: ReadonlySet<string> = new Set(PERMISSIONS);

/** Resolves effective permissions for a role; system roles always hold every permission. */
export function resolveEffectivePermissions(role: {
  isSystem: boolean;
  permissions: readonly string[];
}): Set<Permission> {
  if (role.isSystem) {
    return new Set<Permission>(PERMISSIONS);
  }
  const effective = new Set<Permission>();
  for (const perm of role.permissions) {
    if (VALID_PERMISSIONS.has(perm)) {
      effective.add(perm as Permission);
    }
  }
  return effective;
}

/** System roles (e.g. Administrador) cannot be edited or have permissions removed. */
export function canModifyRole(role: { isSystem: boolean }): boolean {
  return !role.isSystem;
}

export function hasPermission(effective: ReadonlySet<string>, required: Permission): boolean {
  return effective.has(required);
}

