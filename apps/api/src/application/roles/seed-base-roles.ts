import type { Prisma, PrismaClient } from '@prisma/client';
import { BASE_ROLES } from '@tano/shared';

export type DbClient = PrismaClient | Prisma.TransactionClient;

/** Upserts the 6 base roles and their default permissions for a tenant, keyed by role name. */
export async function ensureBaseRolesForTenant(
  db: DbClient,
  tenantId: number,
): Promise<Record<string, { id: number; name: string; isSystem: boolean }>> {
  const byName: Record<string, { id: number; name: string; isSystem: boolean }> = {};

  for (const base of BASE_ROLES) {
    const existing = await db.role.findUnique({
      where: { tenantId_name: { tenantId, name: base.name } },
      select: { id: true, name: true, isSystem: true },
    });

    if (existing) {
      byName[base.name] = existing;
      continue;
    }

    const created = await db.role.create({
      data: {
        tenantId,
        name: base.name,
        isSystem: base.isSystem,
        permissions: {
          create: base.permissions.map((permission) => ({ permission })),
        },
      },
      select: { id: true, name: true, isSystem: true },
    });
    byName[base.name] = created;
  }

  return byName;
}

/** Creates a tenant and its 6 base roles using an existing transaction client. */
export async function createTenantWithBaseRolesIn(tx: Prisma.TransactionClient, data: Prisma.TenantCreateInput) {
  const tenant = await tx.tenant.create({ data });
  const roles = await ensureBaseRolesForTenant(tx, tenant.id);
  return { tenant, roles };
}

/** Creates a tenant along with its 6 preloaded base roles in one transaction. */
export async function createTenantWithBaseRoles(
  prisma: PrismaClient,
  data: Prisma.TenantCreateInput,
) {
  return prisma.$transaction((tx) => createTenantWithBaseRolesIn(tx, data));
}
