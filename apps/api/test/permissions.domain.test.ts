import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@tano/shared';
import {
  canModifyRole,
  hasPermission,
  resolveEffectivePermissions,
} from '../src/domain/permissions.js';

describe('permissions domain', () => {
  it('grants all permissions to a system role regardless of stored rows', () => {
    const effective = resolveEffectivePermissions({ isSystem: true, permissions: [] });
    for (const perm of PERMISSIONS) {
      expect(hasPermission(effective, perm)).toBe(true);
    }
    expect(canModifyRole({ isSystem: true })).toBe(false);
  });

  it('grants only stored valid permissions to editable roles', () => {
    const effective = resolveEffectivePermissions({
      isSystem: false,
      permissions: ['orders.create', 'cash.open', 'unknown.perm'],
    });
    expect(hasPermission(effective, 'orders.create')).toBe(true);
    expect(hasPermission(effective, 'cash.open')).toBe(true);
    expect(hasPermission(effective, 'orders.void')).toBe(false);
    expect(effective.has('unknown.perm' as never)).toBe(false);
    expect(canModifyRole({ isSystem: false })).toBe(true);
  });
});

