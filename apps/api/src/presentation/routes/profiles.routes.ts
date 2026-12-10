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
 * Counts a failed PIN in one atomic UPDATE so concurrent attempts cannot
 * overwrite each other; on the MAX_PIN_ATTEMPTS-th failure it locks the profile.
 */
async function registerFailedPin(profileId: number): Promise<void> {
  // The column is TIMESTAMP without zone and Prisma stores UTC: convert explicitly
  // so the result does not depend on the database session time zone.
  const lockUntil = new Date(Date.now() + PIN_LOCK_MS);
  await prisma.$executeRaw`
    UPDATE "profiles"
    SET "failed_pin_attempts" = CASE
          WHEN "failed_pin_attempts" + 1 >= ${MAX_PIN_ATTEMPTS} THEN 0
          ELSE "failed_pin_attempts" + 1
        END,
        "locked_until" = CASE
          WHEN "failed_pin_attempts" + 1 >= ${MAX_PIN_ATTEMPTS}
            THEN (${lockUntil.toISOString()}::timestamptz AT TIME ZONE 'UTC')
          ELSE "locked_until"
        END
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

    if (profile.lockedUntil && profile.lockedUntil.getTime() > Date.now()) {
      throw new AppError(423, 'Too many failed attempts. Try again in a few minutes.');
    }

    const valid = await bcrypt.compare(pin, profile.pinHash);
    if (!valid) {
      await registerFailedPin(profile.id);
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
