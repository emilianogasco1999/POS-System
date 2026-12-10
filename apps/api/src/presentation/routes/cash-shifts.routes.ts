import { Router, type Router as ExpressRouter } from 'express';
import { closeCashShiftSchema, openCashShiftSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const cashShiftsRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/cash-shifts/open:
 *   get:
 *     tags: [CashShifts]
 *     summary: List currently open cash shifts for the tenant
 *     responses:
 *       200:
 *         description: Open shifts
 */
cashShiftsRouter.get('/open', async (req, res) => {
  const shifts = await prisma.cashShift.findMany({
    where: { tenantId: req.tenantId, status: 'open' },
    include: {
      cashRegister: { select: { id: true, name: true } },
      openedBy: { select: { id: true, name: true } },
    },
    orderBy: { openedAt: 'desc' },
  });

  res.json({ data: shifts });
});

/**
 * @openapi
 * /api/cash-shifts/open:
 *   post:
 *     tags: [CashShifts]
 *     summary: Open a new cash shift on a cash register
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [cashRegisterId]
 *             properties:
 *               cashRegisterId: { type: integer, example: 1 }
 *               openingCash: { type: number, example: 25000 }
 *     responses:
 *       201:
 *         description: Cash shift opened
 */
cashShiftsRouter.post(
  '/open',
  requirePermission('cash.open'),
  validateRequest(openCashShiftSchema),
  async (req, res) => {
  const { cashRegisterId, openingCash, notes } = req.body;

  const cashRegister = await prisma.cashRegister.findFirst({
    where: { id: cashRegisterId, tenantId: req.tenantId, isActive: true },
  });
  if (!cashRegister) throw new AppError(404, 'Cash register not found');

  const existingOpen = await prisma.cashShift.findFirst({
    where: { tenantId: req.tenantId, cashRegisterId, status: 'open' },
  });
  if (existingOpen) {
    throw new AppError(409, 'This cash register already has an open cash shift');
  }

  const shift = await prisma.cashShift.create({
    data: {
      tenantId: req.tenantId,
      cashRegisterId,
      openedById: req.profileId!,
      openingCash,
      notes: notes ?? null,
      status: 'open',
    },
  });

  res.status(201).json({ data: shift });
});

/**
 * @openapi
 * /api/cash-shifts/{id}/close:
 *   post:
 *     tags: [CashShifts]
 *     summary: Close an open cash shift and compute cash difference
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Cash shift closed
 */
cashShiftsRouter.post(
  '/:id/close',
  requirePermission('cash.close'),
  validateRequest(closeCashShiftSchema),
  async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

  const shift = await prisma.cashShift.findFirst({
    where: { id, tenantId: req.tenantId, status: 'open' },
  });
  if (!shift) throw new AppError(404, 'Open cash shift not found');

  const pendingOrders = await prisma.order.count({
    where: { tenantId: req.tenantId, cashShiftId: id, status: { in: ['open', 'pending'] } },
  });
  if (pendingOrders > 0) {
    throw new AppError(
      409,
      `Cannot close the shift: ${pendingOrders} ${pendingOrders === 1 ? 'order is' : 'orders are'} still open or pending`,
      'OPEN_ORDERS',
    );
  }

  const cashSales = await prisma.order.aggregate({
    where: {
      tenantId: req.tenantId,
      cashShiftId: id,
      status: 'paid',
      paymentMethod: 'cash',
    },
    _sum: { totalAmount: true },
  });

  const expectedCash = Number(shift.openingCash) + Number(cashSales._sum.totalAmount ?? 0);
  const cashDifference = Number(req.body.declaredCash) - expectedCash;

  const closed = await prisma.cashShift.update({
    where: { id },
    data: {
      closedById: req.profileId!,
      declaredCash: req.body.declaredCash,
      expectedCash,
      cashDifference,
      notes: req.body.notes ?? shift.notes,
      status: 'closed',
      closedAt: new Date(),
    },
  });

  res.json({ data: closed });
});
