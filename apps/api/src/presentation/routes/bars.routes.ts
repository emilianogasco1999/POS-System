import { Router, type Router as ExpressRouter } from 'express';
import { createBarSchema, updateBarSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const barsRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/bars:
 *   get:
 *     tags: [Bars]
 *     summary: List all bars/tables for the tenant with open shift status
 *     responses:
 *       200:
 *         description: List of bars
 */
barsRouter.get('/', async (req, res) => {
  const [tenant, bars] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: req.tenantId }, select: { maxBars: true } }),
    prisma.bar.findMany({
      where: { tenantId: req.tenantId },
      include: {
        cashShifts: {
          where: { status: 'open' },
          take: 1,
          select: { id: true, openedAt: true, openedById: true, openingCash: true },
        },
      },
      orderBy: { id: 'asc' },
    }),
  ]);

  res.json({
    data: bars.map((b) => ({
      id: b.id,
      name: b.name,
      isActive: b.isActive,
      createdAt: b.createdAt,
      openShift: b.cashShifts[0] ?? null,
    })),
    meta: { maxBars: tenant?.maxBars ?? 2, total: bars.length },
  });
});

/**
 * @openapi
 * /api/bars:
 *   post:
 *     tags: [Bars]
 *     summary: Create a new bar/table (enforces tenant max_bars limit)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string, example: "Barra VIP" }
 *               isActive: { type: boolean, default: true }
 *     responses:
 *       201:
 *         description: Bar created
 */
barsRouter.post('/', validateRequest(createBarSchema), async (req, res) => {
  const { name, isActive } = req.body;

  const tenant = await prisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { maxBars: true },
  });
  if (!tenant) throw new AppError(404, 'Tenant not found');

  const currentCount = await prisma.bar.count({ where: { tenantId: req.tenantId } });
  if (currentCount >= tenant.maxBars) {
    throw new AppError(403, `Plan limit reached: max ${tenant.maxBars} bars allowed`);
  }

  const bar = await prisma.bar.create({
    data: { tenantId: req.tenantId, name, isActive },
  });

  res.status(201).json({ data: bar });
});

/**
 * @openapi
 * /api/bars/{id}:
 *   patch:
 *     tags: [Bars]
 *     summary: Update bar name or active status
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Bar updated
 */
barsRouter.patch('/:id', validateRequest(updateBarSchema), async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid bar ID');

  const existing = await prisma.bar.findFirst({ where: { id, tenantId: req.tenantId } });
  if (!existing) throw new AppError(404, 'Bar not found');

  const updated = await prisma.bar.update({
    where: { id },
    data: req.body,
  });

  res.json({ data: updated });
});
