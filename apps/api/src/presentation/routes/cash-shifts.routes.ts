import { Router, type Router as ExpressRouter } from 'express';
import type { Prisma } from '@prisma/client';
import {
  closeCashShiftSchema,
  createCashMovementSchema,
  openCashShiftSchema,
} from '@tano/shared';
import { computeCashDifference, computeExpectedCash } from '../../domain/cash-shift.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import {
  hasOperatorPermission,
  requirePermission,
  requirePermissionOrPin,
} from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const cashShiftsRouter: ExpressRouter = Router();

async function getShiftTotals(
  tenantId: number,
  cashShiftId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const [cashSales, cashParts, inAgg, outAgg] = await Promise.all([
    // Split bills are counted by their parts below, so their order total is left out here.
    db.order.aggregate({
      where: { tenantId, cashShiftId, status: 'paid', paymentMethod: 'cash', splits: { none: {} } },
      _sum: { totalAmount: true },
    }),
    // Cash parts of a split bill belong to the shift where the part was collected.
    db.orderSplit.aggregate({
      where: {
        tenantId,
        cashShiftId,
        status: 'paid',
        paymentMethod: 'cash',
        order: { status: { not: 'cancelled' } },
      },
      _sum: { amount: true },
    }),
    db.cashMovement.aggregate({
      where: { tenantId, cashShiftId, type: 'in' },
      _sum: { amount: true },
    }),
    db.cashMovement.aggregate({
      where: { tenantId, cashShiftId, type: 'out' },
      _sum: { amount: true },
    }),
  ]);

  return {
    paidCashSales: Number(cashSales._sum.totalAmount ?? 0) + Number(cashParts._sum.amount ?? 0),
    movementsIn: Number(inAgg._sum.amount ?? 0),
    movementsOut: Number(outAgg._sum.amount ?? 0),
  };
}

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
  },
);

cashShiftsRouter.get(
  '/:id/movements',
  requirePermission('cash.movements', 'cash.view_expected', 'cash.close'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

    const shift = await prisma.cashShift.findFirst({
      where: { id, tenantId: req.tenantId },
      select: { id: true },
    });
    if (!shift) throw new AppError(404, 'Cash shift not found');

    const movements = await prisma.cashMovement.findMany({
      where: { tenantId: req.tenantId, cashShiftId: id },
      include: {
        createdBy: { select: { id: true, name: true } },
        authorizedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ data: movements });
  },
);

cashShiftsRouter.post(
  '/:id/movements',
  validateRequest(createCashMovementSchema),
  requirePermissionOrPin('cash.movements'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

    const shift = await prisma.cashShift.findFirst({
      where: { id, tenantId: req.tenantId },
      select: { id: true, status: true },
    });
    if (!shift) throw new AppError(404, 'Cash shift not found');
    if (shift.status !== 'open') {
      throw new AppError(409, 'Cannot record movements on a closed cash shift');
    }

    const { type, amount, reason } = req.body as {
      type: 'in' | 'out';
      amount: number;
      reason: string;
    };

    const movement = await prisma.cashMovement.create({
      data: {
        tenantId: req.tenantId,
        cashShiftId: id,
        createdById: req.profileId!,
        authorizedById: req.authorizedById,
        type,
        amount,
        reason,
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        authorizedBy: { select: { id: true, name: true } },
      },
    });

    res.status(201).json({ data: movement });
  },
);

cashShiftsRouter.get(
  '/:id/summary',
  requirePermission('cash.close', 'cash.view_expected'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

    const shift = await prisma.cashShift.findFirst({
      where: { id, tenantId: req.tenantId },
      include: { cashRegister: { select: { id: true, name: true } } },
    });
    if (!shift) throw new AppError(404, 'Cash shift not found');

    const openingCash = Number(shift.openingCash);
    const canViewExpected = hasOperatorPermission(req, 'cash.view_expected');

    if (!canViewExpected && shift.status === 'open') {
      res.json({
        data: {
          id: shift.id,
          cashRegisterId: shift.cashRegisterId,
          cashRegister: shift.cashRegister,
          status: shift.status,
          openingCash,
          blindCount: true,
          cashSales: null,
          movementsIn: null,
          movementsOut: null,
          expectedCash: null,
        },
      });
      return;
    }

    const totals = await getShiftTotals(req.tenantId, id);
    const expectedCash = computeExpectedCash({ openingCash, ...totals });

    res.json({
      data: {
        id: shift.id,
        cashRegisterId: shift.cashRegisterId,
        cashRegister: shift.cashRegister,
        status: shift.status,
        openingCash,
        blindCount: false,
        cashSales: totals.paidCashSales,
        movementsIn: totals.movementsIn,
        movementsOut: totals.movementsOut,
        expectedCash,
      },
    });
  },
);

cashShiftsRouter.post(
  '/:id/close',
  validateRequest(closeCashShiftSchema),
  requirePermissionOrPin('cash.close'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

    const declaredCash = Number(req.body.declaredCash);

    const closed = await prisma.$transaction(async (tx) => {
      // Lock the shift row: accepting a web order into this shift takes the same lock,
      // so the open-orders check below and the close cannot interleave with an accept.
      const locked = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM cash_shifts
        WHERE id = ${id} AND tenant_id = ${req.tenantId} AND status = 'open'
        FOR UPDATE`;
      if (locked.length === 0) throw new AppError(404, 'Open cash shift not found');
      const shift = await tx.cashShift.findUniqueOrThrow({ where: { id } });

      const pendingOrders = await tx.order.count({
        where: { tenantId: req.tenantId, cashShiftId: id, status: { in: ['open', 'pending'] } },
      });
      if (pendingOrders > 0) {
        throw new AppError(
          409,
          `Cannot close the shift: ${pendingOrders} ${pendingOrders === 1 ? 'order is' : 'orders are'} still open or pending`,
          'OPEN_ORDERS',
        );
      }

      const totals = await getShiftTotals(req.tenantId, id, tx);
      const expectedCash = computeExpectedCash({
        openingCash: Number(shift.openingCash),
        ...totals,
      });
      const cashDifference = computeCashDifference(declaredCash, expectedCash);

      return tx.cashShift.update({
        where: { id },
        data: {
          closedById: req.profileId!,
          declaredCash,
          expectedCash,
          cashDifference,
          notes: req.body.notes ?? shift.notes,
          status: 'closed',
          closedAt: new Date(),
        },
      });
    });

    res.json({ data: closed });
  },
);
