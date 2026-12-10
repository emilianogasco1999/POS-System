import bcrypt from 'bcryptjs';
import { Router, type Router as ExpressRouter } from 'express';
import { tenantLoginSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { createSession, deleteSession } from '../../infrastructure/auth/session-store.js';
import { AppError } from '../middlewares/error-handler.js';
import { clearSessionCookie, readSessionToken, requireSession, setSessionCookie } from '../middlewares/session.js';
import { authLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const tenantsRouter: ExpressRouter = Router();

const INVALID_CREDENTIALS = 'Invalid email or password';
// Compared when the email does not exist, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync('tano-dummy-password', 10);

/**
 * @openapi
 * /api/tenants/login:
 *   post:
 *     tags: [Tenants]
 *     summary: Authenticate a bar owner (tenant) by email and password
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, example: "demo@tano.local" }
 *               password: { type: string, example: "admin1234" }
 *     responses:
 *       200:
 *         description: Tenant authenticated
 *       401:
 *         description: Invalid credentials
 */
tenantsRouter.post(
  '/login',
  authLimiter,
  validateRequest(tenantLoginSchema),
  async (req, res) => {
    const { email, password } = req.body as { email: string; password: string };

    const tenant = await prisma.tenant.findUnique({
      where: { email: email.toLowerCase() },
    });

    const valid = await bcrypt.compare(password, tenant?.passwordHash ?? DUMMY_HASH);
    if (!tenant || !valid) {
      throw new AppError(401, INVALID_CREDENTIALS);
    }

    if (tenant.subscriptionStatus === 'cancelled') {
      throw new AppError(403, 'Subscription is cancelled. Contact support.');
    }

    setSessionCookie(res, await createSession(tenant.id));

    res.json({
      data: {
        id: tenant.id,
        businessName: tenant.businessName,
        email: tenant.email,
        subscriptionStatus: tenant.subscriptionStatus,
        plan: tenant.plan,
        maxCashRegisters: tenant.maxCashRegisters,
      },
    });
  },
);

/**
 * @openapi
 * /api/tenants/logout:
 *   post:
 *     tags:
 *       - Tenants
 *     summary: Ends the device session (business and operator)
 *     responses:
 *       204:
 *         description: Session ended
 */
tenantsRouter.post('/logout', async (req, res) => {
  const token = readSessionToken(req);
  if (token) await deleteSession(token);
  clearSessionCookie(res);
  res.status(204).end();
});

/**
 * @openapi
 * /api/tenants/me:
 *   get:
 *     tags:
 *       - Tenants
 *     summary: Returns the session business, including its current plan
 *     responses:
 *       200:
 *         description: Session business
 *       401:
 *         description: No business session
 */
tenantsRouter.get('/me', requireSession, async (req, res) => {
  const tenant = await prisma.tenant.findUnique({ where: { id: req.tenantId } });
  if (!tenant) throw new AppError(401, 'Authentication required', 'SESSION_REQUIRED');
  res.json({
    data: {
      id: tenant.id,
      businessName: tenant.businessName,
      email: tenant.email,
      subscriptionStatus: tenant.subscriptionStatus,
      plan: tenant.plan,
      maxCashRegisters: tenant.maxCashRegisters,
    },
  });
});
