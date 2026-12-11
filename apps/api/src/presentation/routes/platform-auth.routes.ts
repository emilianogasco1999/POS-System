import bcrypt from 'bcryptjs';
import { Router, type Router as ExpressRouter } from 'express';
import { platformLoginSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { createPlatformSession, deletePlatformSession } from '../../infrastructure/auth/platform-session-store.js';
import { AppError } from '../middlewares/error-handler.js';
import {
  clearPlatformCookie,
  readPlatformToken,
  requirePlatformAdmin,
  setPlatformCookie,
} from '../middlewares/platform-session.js';
import { platformLoginLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const platformAuthRouter: ExpressRouter = Router();

const INVALID_CREDENTIALS = 'Invalid email or password';
// Compared when the email does not exist, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync('tano-dummy-password', 10);

/**
 * @openapi
 * /api/platform/auth/login:
 *   post:
 *     tags: [Platform]
 *     summary: Authenticate a Tano platform admin by email and password
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, example: "superadmin@tano.local" }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: Platform admin authenticated; sets the tano_platform cookie
 *       401:
 *         description: Invalid credentials
 */
platformAuthRouter.post('/login', platformLoginLimiter, validateRequest(platformLoginSchema), async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };

  const admin = await prisma.platformAdmin.findUnique({ where: { email: email.toLowerCase() } });
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !admin.isActive || !valid) {
    throw new AppError(401, INVALID_CREDENTIALS);
  }

  setPlatformCookie(res, await createPlatformSession(admin.id));
  res.json({ data: { id: admin.id, name: admin.name, email: admin.email } });
});

/**
 * @openapi
 * /api/platform/auth/logout:
 *   post:
 *     tags: [Platform]
 *     summary: End the platform admin session
 *     responses:
 *       200:
 *         description: Session ended
 */
platformAuthRouter.post('/logout', async (req, res) => {
  const token = readPlatformToken(req);
  if (token) await deletePlatformSession(token);
  clearPlatformCookie(res);
  res.json({ data: { ok: true } });
});

/**
 * @openapi
 * /api/platform/auth/me:
 *   get:
 *     tags: [Platform]
 *     summary: Current platform admin
 *     responses:
 *       200:
 *         description: The authenticated platform admin
 *       401:
 *         description: No platform session
 */
platformAuthRouter.get('/me', requirePlatformAdmin, async (req, res) => {
  const admin = await prisma.platformAdmin.findUnique({
    where: { id: req.platformAdminId },
    select: { id: true, name: true, email: true },
  });
  if (!admin) throw new AppError(401, 'Platform authentication required', 'PLATFORM_SESSION_REQUIRED');
  res.json({ data: admin });
});
