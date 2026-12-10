import bcrypt from 'bcryptjs';
import { Router, type Router as ExpressRouter } from 'express';
import { tenantLoginSchema } from '@pos/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { authLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const tenantsRouter: ExpressRouter = Router();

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
 *               email: { type: string, example: "demo@novapos.local" }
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

    if (!tenant) {
      throw new AppError(401, 'Invalid email or password');
    }

    if (tenant.subscriptionStatus === 'cancelled') {
      throw new AppError(403, 'Subscription is cancelled. Contact support.');
    }

    const valid = await bcrypt.compare(password, tenant.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password');
    }

    res.json({
      data: {
        id: tenant.id,
        businessName: tenant.businessName,
        email: tenant.email,
        subscriptionStatus: tenant.subscriptionStatus,
        maxBars: tenant.maxBars,
      },
    });
  },
);
