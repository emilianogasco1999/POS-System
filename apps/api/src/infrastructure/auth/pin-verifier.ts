import bcrypt from 'bcryptjs';
import type { Permission } from '@tano/shared';
import { resolveEffectivePermissions } from '../../domain/permissions.js';
import { AppError } from '../../presentation/middlewares/error-handler.js';
import { prisma } from '../database/prisma.client.js';

/** Failed PIN attempts in a row before the profile is locked. */
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_MS = 5 * 60 * 1000;

export interface VerifiedProfile {
  id: number;
  tenantId: number;
  name: string;
  roleId: number;
  role: string;
  isSystemRole: boolean;
  permissions: Permission[];
}

/**
 * Reserves one PIN attempt in a single atomic UPDATE, before the PIN is compared,
 * so a burst of concurrent requests cannot get more than MAX_PIN_ATTEMPTS compares.
 * An expired lock is cleared here. Returns the reserved attempt number, or null
 * when the profile is locked or has no attempts left.
 */
async function reservePinAttempt(profileId: number): Promise<number | null> {
  const nowUtc = new Date().toISOString();
  const rows = await prisma.$queryRaw<Array<{ failed_pin_attempts: number }>>`
    UPDATE "profiles"
    SET "failed_pin_attempts" = CASE
          WHEN "locked_until" IS NOT NULL THEN 1
          ELSE "failed_pin_attempts" + 1
        END,
        "locked_until" = NULL
    WHERE "id" = ${profileId}
      AND ("locked_until" IS NULL OR "locked_until" <= (${nowUtc}::timestamptz AT TIME ZONE 'UTC'))
      AND "failed_pin_attempts" < ${MAX_PIN_ATTEMPTS}
    RETURNING "failed_pin_attempts"`;
  return rows[0]?.failed_pin_attempts ?? null;
}

/** Locks the profile once the reserved attempt was the last one allowed. */
async function lockIfExhausted(profileId: number, reserved: number): Promise<void> {
  if (reserved < MAX_PIN_ATTEMPTS) return;
  const lockUntil = new Date(Date.now() + PIN_LOCK_MS);
  await prisma.$executeRaw`
    UPDATE "profiles"
    SET "failed_pin_attempts" = 0,
        "locked_until" = (${lockUntil.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    WHERE "id" = ${profileId}`;
}

/**
 * Verifies an active tenant profile's PIN with atomic burst-safe lockout protection
 * and returns the profile with its resolved effective permissions.
 */
export async function verifyTenantProfilePin(
  tenantId: number,
  profileId: number,
  pin: string,
  invalidMessage = 'Invalid profile or PIN',
): Promise<VerifiedProfile> {
  const profile = await prisma.profile.findFirst({
    where: { id: profileId, tenantId, isActive: true },
    include: {
      role: {
        include: {
          permissions: { select: { permission: true } },
        },
      },
    },
  });

  if (!profile) {
    throw new AppError(401, invalidMessage);
  }

  const reserved = await reservePinAttempt(profile.id);
  if (reserved === null) {
    throw new AppError(423, 'Too many failed attempts. Try again in a few minutes.');
  }

  const valid = await bcrypt.compare(pin, profile.pinHash);
  if (!valid) {
    await lockIfExhausted(profile.id, reserved);
    throw new AppError(401, invalidMessage);
  }

  await prisma.profile.update({
    where: { id: profile.id },
    data: { failedPinAttempts: 0, lockedUntil: null },
  });

  const permissions = Array.from(
    resolveEffectivePermissions({
      isSystem: profile.role.isSystem,
      permissions: profile.role.permissions.map((p) => p.permission),
    }),
  );

  return {
    id: profile.id,
    tenantId: profile.tenantId,
    name: profile.name,
    roleId: profile.role.id,
    role: profile.role.name,
    isSystemRole: profile.role.isSystem,
    permissions,
  };
}

