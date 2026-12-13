import type { Prisma } from '@prisma/client';
import { MAX_ADMINS_BY_PLAN, type TenantPlan } from '@tano/shared';
import { AppError } from '../../presentation/middlewares/error-handler.js';

/** Profiles holding the Administrador (system) role, active or not: deactivating one does not free its place. */
export function countAdmins(tx: Prisma.TransactionClient, tenantId: number): Promise<number> {
  return tx.profile.count({ where: { tenantId, role: { isSystem: true } } });
}

/**
 * Call inside a transaction before giving the Administrador role to a profile. It locks the tenant row so two
 * simultaneous assignments cannot both take the last place, then refuses when the plan has no place left.
 */
export async function reserveAdminSlot(tx: Prisma.TransactionClient, tenantId: number): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ plan: TenantPlan }>>`
    SELECT plan::text AS plan FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
  const plan = rows[0]?.plan;
  if (!plan) throw new AppError(404, 'Tenant not found');

  const max = MAX_ADMINS_BY_PLAN[plan];
  if ((await countAdmins(tx, tenantId)) >= max) {
    throw new AppError(
      409,
      `Your plan allows up to ${max} administrator${max === 1 ? '' : 's'}`,
      'ADMIN_LIMIT_REACHED',
    );
  }
}
