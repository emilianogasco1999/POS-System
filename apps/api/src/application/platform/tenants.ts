import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import {
  MAX_ADMINS_BY_PLAN,
  type CreatePlatformAdminProfileInput,
  type CreatePlatformTenantInput,
  type UpdatePlatformProfileInput,
  type UpdatePlatformTenantInput,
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
  role: { select: { id: true, name: true } },
} satisfies Prisma.ProfileSelect;

function formatAdmin(profile: { id: number; name: string; isActive: boolean; role: { id: number; name: string } }) {
  return { id: profile.id, name: profile.name, role: profile.role.name, roleId: profile.role.id, isActive: profile.isActive };
}

/** Calendar day as YYYY-MM-DD (the columns are DATE, stored at UTC midnight). */
const dayString = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);
const parseDay = (value: string | null | undefined): Date | null | undefined =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);

/** Today in Argentina as a UTC-midnight date, so a new bar starts on the local calendar day. */
function todayInArgentina(): Date {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
  return new Date(`${day}T00:00:00.000Z`);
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
      subscriptionEndsAt: true,
      createdAt: true,
      _count: { select: { profiles: true } },
    },
  });
  return rows.map(({ _count, subscriptionEndsAt, ...tenant }) => ({
    ...tenant,
    subscriptionEndsAt: dayString(subscriptionEndsAt),
    profilesCount: _count.profiles,
  }));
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
        subscriptionStartsAt: todayInArgentina(),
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
      subscriptionStartsAt: true,
      subscriptionEndsAt: true,
      internalNotes: true,
      createdAt: true,
      roles: { orderBy: { id: 'asc' }, select: { id: true, name: true, isSystem: true } },
      _count: { select: { cashRegisters: true } },
      profiles: {
        orderBy: { id: 'asc' },
        select: { ...profileSelect, lockedUntil: true, failedPinAttempts: true },
      },
    },
  });
  if (!tenant) throw new AppError(404, 'Tenant not found');

  const now = Date.now();
  const { _count, profiles, roles, subscriptionStartsAt, subscriptionEndsAt, ...rest } = tenant;
  return {
    roles,
    tenant: {
      ...rest,
      subscriptionStartsAt: dayString(subscriptionStartsAt),
      subscriptionEndsAt: dayString(subscriptionEndsAt),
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

/** Edits a tenant: data, plan, subscription status and the (informational) subscription window. */
export async function updateTenant(tenantId: number, input: UpdatePlatformTenantInput) {
  const current = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { subscriptionStartsAt: true, subscriptionEndsAt: true, _count: { select: { cashRegisters: true } } },
  });
  if (!current) throw new AppError(404, 'Tenant not found');

  const startsAt = parseDay(input.subscriptionStartsAt);
  const endsAt = parseDay(input.subscriptionEndsAt);
  const nextStart = startsAt === undefined ? current.subscriptionStartsAt : startsAt;
  const nextEnd = endsAt === undefined ? current.subscriptionEndsAt : endsAt;
  if (nextStart && nextEnd && nextEnd < nextStart) {
    throw new AppError(400, 'The end date cannot be before the start date');
  }
  if (input.maxCashRegisters !== undefined && input.maxCashRegisters < current._count.cashRegisters) {
    throw new AppError(
      409,
      `The bar already has ${current._count.cashRegisters} cash registers`,
      'CASH_REGISTERS_OVER_LIMIT',
    );
  }

  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      businessName: input.businessName,
      whatsappNumber: input.whatsappNumber,
      plan: input.plan,
      subscriptionStatus: input.subscriptionStatus,
      maxCashRegisters: input.maxCashRegisters,
      internalNotes: input.internalNotes,
      subscriptionStartsAt: startsAt,
      subscriptionEndsAt: endsAt,
    },
  });
  return getTenantDetail(tenantId);
}

/**
 * Switches a profile on or off, or changes its role. Giving the Administrador role respects the plan cap;
 * switching a profile off sends the devices using it back to the profile selector.
 */
export async function updateTenantProfile(tenantId: number, profileId: number, input: UpdatePlatformProfileInput) {
  const profile = await prisma.profile.findFirst({
    where: { id: profileId, tenantId },
    select: { id: true, role: { select: { isSystem: true } } },
  });
  if (!profile) throw new AppError(404, 'Profile not found');

  const role =
    input.roleId === undefined
      ? null
      : await prisma.role.findFirst({ where: { id: input.roleId, tenantId }, select: { id: true, isSystem: true } });
  if (input.roleId !== undefined && !role) throw new AppError(404, 'Role not found');

  const updated = await prisma.$transaction(async (tx) => {
    if (role?.isSystem && !profile.role.isSystem) await reserveAdminSlot(tx, tenantId);
    const row = await tx.profile.update({
      where: { id: profileId },
      data: { isActive: input.isActive, roleId: input.roleId },
      select: profileSelect,
    });
    if (input.isActive === false) {
      await tx.session.updateMany({ where: { tenantId, profileId }, data: { profileId: null } });
    }
    return row;
  });
  return formatAdmin(updated);
}
