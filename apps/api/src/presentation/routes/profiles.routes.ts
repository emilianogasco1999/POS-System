import bcrypt from 'bcryptjs';
import { Router, type Router as ExpressRouter } from 'express';
import { pinLoginSchema } from '@tano/shared';
import { setSessionProfile } from '../../infrastructure/auth/session-store.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { authLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const profilesRouter: ExpressRouter = Router();

const INVALID_PIN = 'Invalid profile or PIN';
/** Failed PIN attempts in a row before the profile is locked. */
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 5 * 60 * 1000;

/**
 * Reserves one PIN attempt in a single atomic UPDATE, before the PIN is compared,
 * so a burst of concurrent requests cannot get more than MAX_PIN_ATTEMPTS compares.
 * An expired lock is cleared here. Returns the reserved attempt number, or null
 * when the profile is locked or has no attempts left.
 */
async function reservePinAttempt(profileId: number): Promise<number | null> {
  // The column is TIMESTAMP without zone and Prisma stores UTC: convert explicitly
  // so the result does not depend on the database session time zone.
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
 * @openapi
 * /api/profiles:
 *   get:
 *     tags: [Profiles]
 *     summary: List active cashier/admin profiles for the current tenant
 *     responses:
 *       200:
 *         description: Active profiles list
 */
profilesRouter.get('/', async (req, res) => {
  const profiles = await prisma.profile.findMany({
    where: { tenantId: req.tenantId, isActive: true },
    select: { id: true, name: true, role: true, isActive: true, createdAt: true },
    orderBy: { id: 'asc' },
  });
  res.json({ data: profiles });
});

/**
 * @openapi
 * /api/profiles/pin-login:
 *   post:
 *     tags: [Profiles]
 *     summary: Authenticate a cashier profile with numeric PIN
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [profileId, pin]
 *             properties:
 *               profileId: { type: integer, example: 1 }
 *               pin: { type: string, example: "123456" }
 *     responses:
 *       200:
 *         description: PIN verified
 *       401:
 *         description: Invalid PIN
 */
profilesRouter.post(
  '/pin-login',
  authLimiter,
  validateRequest(pinLoginSchema),
  async (req, res) => {
    const { profileId, pin } = req.body;
    const profile = await prisma.profile.findFirst({
      where: { id: profileId, tenantId: req.tenantId, isActive: true },
    });

    if (!profile) {
      throw new AppError(401, INVALID_PIN);
    }

    const reserved = await reservePinAttempt(profile.id);
    if (reserved === null) {
      throw new AppError(423, 'Too many failed attempts. Try again in a few minutes.');
    }

    const valid = await bcrypt.compare(pin, profile.pinHash);
    if (!valid) {
      await lockIfExhausted(profile.id, reserved);
      throw new AppError(401, INVALID_PIN);
    }

    await prisma.profile.update({
      where: { id: profile.id },
      data: { failedPinAttempts: 0, lockedUntil: null },
    });
    await setSessionProfile(req.sessionId, profile.id);

    res.json({
      data: {
        id: profile.id,
        tenantId: profile.tenantId,
        name: profile.name,
        role: profile.role,
      },
    });
  },
);

/**
 * @openapi
 * /api/profiles/logout:
 *   post:
 *     tags:
 *       - Profiles
 *     summary: Logs the operator out and keeps the business session
 *     responses:
 *       204:
 *         description: Operator logged out
 */
profilesRouter.post('/logout', async (req, res) => {
  await setSessionProfile(req.sessionId, null);
  res.status(204).end();
});
