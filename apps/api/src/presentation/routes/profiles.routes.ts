import bcrypt from 'bcryptjs';
import { Router, type Router as ExpressRouter } from 'express';
import { pinLoginSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { authLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const profilesRouter: ExpressRouter = Router();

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
      throw new AppError(401, 'Invalid profile or PIN');
    }

    const valid = await bcrypt.compare(pin, profile.pinHash);
    if (!valid) {
      throw new AppError(401, 'Invalid profile or PIN');
    }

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
