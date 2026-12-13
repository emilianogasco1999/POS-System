import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import {
  MAX_ADMINS_BY_PLAN,
  type CreatePlatformAdminProfileInput,
  type CreatePlatformTenantInput,
} from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../../presentation/middlewares/error-handler.js';
import { countAdmins, reserveAdminSlot } from '../roles/admin-limit.js';
import { createTenantWithBaseRolesIn } from '../roles/seed-base-roles.js';

const BCRYPT_ROUNDS = 10;
const ADMIN_ROLE_NAME = 'Administrador';
const DEFAULT_REGISTERS = { standard: 2, premium: 6 } as const;

const profileSelect = {
  id: true,
  name: true,
  isActive: true,
  role: { select: { name: true } },
} satisfies Prisma.ProfileSelect;

function formatAdmin(profile: { id: number; name: string; isActive: boolean; role: { name: string } }) {
  return { id: profile.id, name: profile.name, role: profile.role.name, isActive: profile.isActive };
}

function parseId(value: unknown, label: string): number {
  const id = Number.parseInt(String(value), 10);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, `Invalid ${label}`);
  return id;
}

export const parseTenantId = (value: unknown) => parseId(value, 'tenant ID');
export const parseProfileId = (value: unknown) => parseId(value, 'profile ID');

/** Tenants newest first, with the number of profiles each one has. */
export async function listTenants() {
  const rows = await prisma.tenant.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      businessName: true,
      email: true,
      slug: true,
      plan: true,
      subscriptionStatus: true,
      maxCashRegisters: true,
      createdAt: true,
      _count: { select: { profiles: true } },
    },
  });
  return rows.map(({ _count, ...tenant }) => ({ ...tenant, profilesCount: _count.profiles }));
}

/** Creates tenant, base roles, "Caja Principal" and the first Administrador profile in one transaction. */
export async function createTenant(input: CreatePlatformTenantInput) {
  const email = input.email.toLowerCase();

  const [emailTaken, slugTaken] = await Promise.all([
    prisma.tenant.findUnique({ where: { email }, select: { id: true } }),
    prisma.tenant.findUnique({ where: { slug: input.slug }, select: { id: true } }),
  ]);
  if (emailTaken) throw new AppError(409, 'Email already in use');
  if (slugTaken) throw new AppError(409, 'Slug already in use');

  const [passwordHash, pinHash] = await Promise.all([
    bcrypt.hash(input.password, BCRYPT_ROUNDS),
    bcrypt.hash(input.adminPin, BCRYPT_ROUNDS),
  ]);

  try {
    return await prisma.$transaction(async (tx) => {
      const { tenant, roles } = await createTenantWithBaseRolesIn(tx, {
        businessName: input.businessName,
        email,
        slug: input.slug,
        whatsappNumber: input.whatsappNumber ?? null,
        passwordHash,
        plan: input.plan,
        maxCashRegisters: input.maxCashRegisters ?? DEFAULT_REGISTERS[input.plan],
        subscriptionStatus: 'active',
      });
      await tx.cashRegister.create({ data: { tenantId: tenant.id, name: 'Caja Principal' } });
      const admin = await tx.profile.create({
        data: { tenantId: tenant.id, name: input.adminName, roleId: roles[ADMIN_ROLE_NAME]!.id, pinHash },
        select: profileSelect,
      });
      return {
        tenant: {
          id: tenant.id,
          businessName: tenant.businessName,
          email: tenant.email,
          slug: tenant.slug,
          whatsappNumber: tenant.whatsappNumber,
          plan: tenant.plan,
          subscriptionStatus: tenant.subscriptionStatus,
          maxCashRegisters: tenant.maxCashRegisters,
          createdAt: tenant.createdAt,
        },
        admin: formatAdmin(admin),
      };
    });
  } catch (err) {
    // A concurrent create can win the unique index between the check and the insert.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const target = String(err.meta?.target ?? '');
      throw new AppError(409, target.includes('slug') ? 'Slug already in use' : 'Email already in use');
    }
    throw err;
  }
}

/** Tenant detail with its profiles (no hashes) and cash register count. */
export async function getTenantDetail(tenantId: number) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      businessName: true,
      email: true,
      slug: true,
      whatsappNumber: true,
      plan: true,
      subscriptionStatus: true,
      maxCashRegisters: true,
      createdAt: true,
      _count: { select: { cashRegisters: true } },
      profiles: {
        orderBy: { id: 'asc' },
        select: { ...profileSelect, lockedUntil: true, failedPinAttempts: true },
      },
    },
  });
  if (!tenant) throw new AppError(404, 'Tenant not found');

  const now = Date.now();
  const { _count, profiles, ...rest } = tenant;
  return {
    tenant: {
      ...rest,
      cashRegistersCount: _count.cashRegisters,
      adminCount: await countAdmins(prisma, tenantId),
      maxAdmins: MAX_ADMINS_BY_PLAN[tenant.plan],
    },
    profiles: profiles.map((p) => ({
      ...formatAdmin(p),
      locked: p.lockedUntil !== null && p.lockedUntil.getTime() > now,
      failedPinAttempts: p.failedPinAttempts,
    })),
  };
}

async function requireTenant(tenantId: number): Promise<void> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) throw new AppError(404, 'Tenant not found');
}

/** Adds a profile with the tenant's Administrador role. */
export async function createTenantAdmin(tenantId: number, input: CreatePlatformAdminProfileInput) {
  await requireTenant(tenantId);
  const role = await prisma.role.findUnique({
    where: { tenantId_name: { tenantId, name: ADMIN_ROLE_NAME } },
    select: { id: true },
  });
  if (!role) throw new AppError(409, `Tenant has no ${ADMIN_ROLE_NAME} role`);

  const pinHash = await bcrypt.hash(input.pin, BCRYPT_ROUNDS);
  const profile = await prisma.$transaction(async (tx) => {
    await reserveAdminSlot(tx, tenantId);
    return tx.profile.create({
      data: { tenantId, roleId: role.id, name: input.name, pinHash },
      select: profileSelect,
    });
  });
  return formatAdmin(profile);
}

/** Sets a new PIN, clears attempts and lock, and sends the devices using the profile back to the selector. */
export async function resetProfilePin(tenantId: number, profileId: number, pin: string): Promise<void> {
  const pinHash = await bcrypt.hash(pin, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    const updated = await tx.profile.updateMany({
      where: { id: profileId, tenantId },
      data: { pinHash, failedPinAttempts: 0, lockedUntil: null },
    });
    if (updated.count === 0) throw new AppError(404, 'Profile not found');
    await tx.session.updateMany({ where: { tenantId, profileId }, data: { profileId: null } });
  });
}
