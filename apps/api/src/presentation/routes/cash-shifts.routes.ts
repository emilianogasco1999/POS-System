import { SHIFT_AUDIENCE, publishHint } from '../../application/realtime-events.js';
import { Router, type Router as ExpressRouter } from 'express';
import type { Prisma } from '@prisma/client';
import {
  ORDER_ORIGINS,
  orderOrigin,
  closeCashShiftSchema,
  createCashMovementSchema,
  listCashShiftsQuerySchema,
  openCashShiftSchema,
} from '@tano/shared';
import { isShiftNumberConflict, nextShiftNumber } from '../../application/cash-shift-number.js';
import { businessDayRange } from '../../domain/business-day.js';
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

/** Paid sales of a shift by payment method; split bills count by their parts, like the cash totals. */
async function getSalesByMethod(tenantId: number, cashShiftId: number) {
  const [orders, parts, ordersCount] = await Promise.all([
    prisma.order.groupBy({
      by: ['paymentMethod'],
      where: { tenantId, cashShiftId, status: 'paid', splits: { none: {} } },
      _sum: { totalAmount: true },
    }),
    prisma.orderSplit.groupBy({
      by: ['paymentMethod'],
      where: {
        tenantId,
        cashShiftId,
        status: 'paid',
        paymentMethod: { not: null },
        order: { status: { not: 'cancelled' } },
      },
      _sum: { amount: true },
    }),
    prisma.order.count({ where: { tenantId, cashShiftId, status: 'paid' } }),
  ]);
  const salesByMethod: Record<string, number> = {};
  for (const row of orders) {
    salesByMethod[row.paymentMethod] =
      (salesByMethod[row.paymentMethod] ?? 0) + Number(row._sum.totalAmount ?? 0);
  }
  for (const row of parts) {
    if (!row.paymentMethod) continue;
    salesByMethod[row.paymentMethod] =
      (salesByMethod[row.paymentMethod] ?? 0) + Number(row._sum.amount ?? 0);
  }
  return { salesByMethod, ordersCount };
}

const HISTORY_LIMIT = 200;
const ORDERS_LIMIT = 500;

/** A planned shift end further than this is almost surely a typo (e.g. the wrong day). */
const MAX_PLANNED_SHIFT_MS = 24 * 60 * 60 * 1000;

/** Paid sales count and total per shift, in one pass (split bills count by their paid parts). */
async function getSalesTotalsByShift(tenantId: number, shiftIds: number[]) {
  const totals = new Map<number, { ordersCount: number; salesTotal: number }>();
  if (shiftIds.length === 0) return totals;
  const [orders, parts, counts] = await Promise.all([
    prisma.order.groupBy({
      by: ['cashShiftId'],
      where: { tenantId, cashShiftId: { in: shiftIds }, status: 'paid', splits: { none: {} } },
      _sum: { totalAmount: true },
    }),
    prisma.orderSplit.groupBy({
      by: ['cashShiftId'],
      where: {
        tenantId,
        cashShiftId: { in: shiftIds },
        status: 'paid',
        paymentMethod: { not: null },
        order: { status: { not: 'cancelled' } },
      },
      _sum: { amount: true },
    }),
    prisma.order.groupBy({
      by: ['cashShiftId'],
      where: { tenantId, cashShiftId: { in: shiftIds }, status: 'paid' },
      _count: { _all: true },
    }),
  ]);
  const entry = (id: number) => {
    let current = totals.get(id);
    if (!current) {
      current = { ordersCount: 0, salesTotal: 0 };
      totals.set(id, current);
    }
    return current;
  };
  for (const row of orders) if (row.cashShiftId !== null) entry(row.cashShiftId).salesTotal += Number(row._sum.totalAmount ?? 0);
  for (const row of parts) if (row.cashShiftId !== null) entry(row.cashShiftId).salesTotal += Number(row._sum.amount ?? 0);
  for (const row of counts) if (row.cashShiftId !== null) entry(row.cashShiftId).ordersCount = row._count._all;
  return totals;
}

cashShiftsRouter.get(
  '/',
  requirePermission('cash.view_expected', 'cash.close'),
  async (req, res) => {
    const parsed = listCashShiftsQuerySchema.safeParse(req.query);
    if (!parsed.success) throw new AppError(400, 'Invalid filters');
    const { status, from, to, cashRegisterId } = parsed.data;

    const closedAt: Prisma.DateTimeNullableFilter = {};
    if (from) closedAt.gte = businessDayRange(from).start;
    if (to) closedAt.lt = businessDayRange(to).end;
    const closedFilter: Prisma.CashShiftWhereInput = {
      status: 'closed',
      ...(from || to ? { closedAt } : {}),
    };

    const shifts = await prisma.cashShift.findMany({
      where: {
        tenantId: req.tenantId,
        ...(cashRegisterId ? { cashRegisterId } : {}),
        // `all` also brings the shifts still running, whatever the date range.
        ...(status === 'all' ? { OR: [closedFilter, { status: 'open' }] } : closedFilter),
      },
      include: {
        cashRegister: { select: { name: true } },
        openedBy: { select: { id: true, name: true } },
        closedBy: { select: { id: true, name: true } },
      },
      orderBy:
        status === 'all' ? [{ openedAt: 'desc' }, { id: 'desc' }] : [{ closedAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_LIMIT,
    });

    const totals = await getSalesTotalsByShift(
      req.tenantId,
      shifts.map((shift) => shift.id),
    );
    const canViewExpected = hasOperatorPermission(req, 'cash.view_expected');

    res.json({
      data: shifts.map((shift) => {
        const isOpen = shift.status === 'open';
        const sales = totals.get(shift.id) ?? { ordersCount: 0, salesTotal: 0 };
        return {
          id: shift.id,
          shiftNumber: shift.shiftNumber,
          cashRegisterId: shift.cashRegisterId,
          cashRegisterName: shift.cashRegister.name,
          status: shift.status,
          openedBy: shift.openedBy,
          closedBy: shift.closedBy,
          openedAt: shift.openedAt,
          closedAt: shift.closedAt,
          openingCash: Number(shift.openingCash),
          // A running shift has no arqueo yet.
          expected: isOpen ? null : Number(shift.expectedCash ?? 0),
          declared: isOpen ? null : Number(shift.declaredCash ?? 0),
          difference: isOpen ? null : Number(shift.cashDifference ?? 0),
          ordersCount: sales.ordersCount,
          // Blind counting: while open, the total would reveal the cash sales.
          salesTotal: isOpen && !canViewExpected ? null : sales.salesTotal,
        };
      }),
    });
  },
);

/**
 * @openapi
 * /api/cash-shifts/{id}/orders:
 *   get:
 *     tags: [CashShifts]
 *     summary: Orders of a shift with items, amount, payment method and status (audit)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: "{ cashHidden, truncated, orders }; newest first, at most 500. cashHidden is true when an open shift's cash orders are left out (blind counting); truncated is true when older orders were cut" }
 *       403: { description: Needs cash.view_expected or cash.close }
 *       404: { description: Cash shift not found }
 */
cashShiftsRouter.get(
  '/:id/orders',
  requirePermission('cash.view_expected', 'cash.close'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid shift ID');

    const shift = await prisma.cashShift.findFirst({
      where: { id, tenantId: req.tenantId },
      select: { status: true },
    });
    if (!shift) throw new AppError(404, 'Cash shift not found');

    // Blind counting: an open shift must not reveal its cash sales to someone who may not see them.
    const cashHidden = shift.status === 'open' && !hasOperatorPermission(req, 'cash.view_expected');
    const cashMoney: Prisma.OrderWhereInput = {
      OR: [
        { status: { in: ['paid', 'cancelled'] }, paymentMethod: 'cash', splits: { none: {} } },
        { splits: { some: { paymentMethod: 'cash' } } },
      ],
    };

    const orders = await prisma.order.findMany({
      where: { tenantId: req.tenantId, cashShiftId: id, ...(cashHidden ? { NOT: cashMoney } : {}) },
      include: {
        createdBy: { select: { id: true, name: true } },
        table: { select: { name: true, area: true } },
        items: {
          orderBy: { id: 'asc' },
          include: {
            pickedUpBy: { select: { id: true, name: true } },
            deliveredBy: { select: { id: true, name: true } },
          },
        },
        splits: { orderBy: { partNumber: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      // One extra row tells whether the list was cut, so the audit never looks complete when it is not.
      take: ORDERS_LIMIT + 1,
    });
    const truncated = orders.length > ORDERS_LIMIT;
    if (truncated) orders.length = ORDERS_LIMIT;

    // Totals per origin cover the whole shift (not just the listed page), paid sales only.
    const paid = await prisma.order.findMany({
      where: { tenantId: req.tenantId, cashShiftId: id, status: 'paid', ...(cashHidden ? { NOT: cashMoney } : {}) },
      select: { channel: true, fulfillment: true, tableId: true, accountName: true, totalAmount: true },
    });
    const totals = new Map<string, { ordersCount: number; total: number }>();
    for (const order of paid) {
      const entry = totals.get(orderOrigin(order)) ?? { ordersCount: 0, total: 0 };
      entry.ordersCount += 1;
      entry.total += Number(order.totalAmount);
      totals.set(orderOrigin(order), entry);
    }
    const byOrigin = ORDER_ORIGINS.filter((origin) => totals.has(origin)).map((origin) => ({
      origin,
      ...totals.get(origin)!,
    }));

    res.json({
      data: {
        cashHidden,
        truncated,
        byOrigin,
        orders: orders.map((order) => ({
          id: order.id,
          ticketNumber: order.ticketNumber,
          status: order.status,
          channel: order.channel,
          paymentMethod: order.paymentMethod,
          totalAmount: Number(order.totalAmount),
          createdAt: order.createdAt,
          createdBy: order.createdBy,
          origin: orderOrigin(order),
          tableName: order.table?.name ?? null,
          tableArea: order.table?.area ?? null,
          accountName: order.accountName,
          customerName: order.customerName,
          items: order.items.map((item) => ({
            id: item.id,
            productName: item.productNameSnapshot,
            quantity: item.quantity,
            subtotal: Number(item.subtotal),
            note: item.note,
            prepStatus: item.prepStatus,
            pickedUpBy: item.pickedUpBy,
            deliveredBy: item.deliveredBy,
          })),
          splits: order.splits.map((part) => ({
            partNumber: part.partNumber,
            amount: Number(part.amount),
            status: part.status,
            paymentMethod: part.paymentMethod,
          })),
        })),
      },
    });
  },
);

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
    const { cashRegisterId, openingCash, notes, plannedEndAt } = req.body as {
      cashRegisterId: number;
      openingCash: number;
      notes?: string | null;
      plannedEndAt?: string | null;
    };

    const plannedEnd = plannedEndAt ? new Date(plannedEndAt) : null;
    if (plannedEnd && (plannedEnd.getTime() <= Date.now() || plannedEnd.getTime() > Date.now() + MAX_PLANNED_SHIFT_MS)) {
      throw new AppError(400, 'The planned end must be in the next 24 hours');
    }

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

    // The number is the tenant's last + 1; two simultaneous openings collide on the unique index, so retry.
    let shift;
    for (let attempt = 1; ; attempt++) {
      try {
        shift = await prisma.$transaction(async (tx) =>
          tx.cashShift.create({
            data: {
              tenantId: req.tenantId,
              shiftNumber: await nextShiftNumber(tx, req.tenantId),
              cashRegisterId,
              openedById: req.profileId!,
              openingCash,
              notes: notes ?? null,
              plannedEndAt: plannedEnd,
              status: 'open',
            },
          }),
        );
        break;
      } catch (err) {
        if (!isShiftNumberConflict(err) || attempt >= 5) throw err;
      }
    }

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
      include: {
        cashRegister: { select: { id: true, name: true } },
        openedBy: { select: { id: true, name: true } },
        closedBy: { select: { id: true, name: true } },
      },
    });
    if (!shift) throw new AppError(404, 'Cash shift not found');

    const openingCash = Number(shift.openingCash);
    const canViewExpected = hasOperatorPermission(req, 'cash.view_expected');

    if (!canViewExpected && shift.status === 'open') {
      // Non-cash sales are what the digital channels must show; cash stays out so the count remains blind.
      const nonCashSales = { ...(await getSalesByMethod(req.tenantId, id)).salesByMethod };
      delete nonCashSales.cash;
      res.json({
        data: {
          id: shift.id,
          shiftNumber: shift.shiftNumber,
          cashRegisterId: shift.cashRegisterId,
          cashRegister: shift.cashRegister,
          status: shift.status,
          openingCash,
          blindCount: true,
          cashSales: null,
          movementsIn: null,
          movementsOut: null,
          expectedCash: null,
          plannedEndAt: shift.plannedEndAt,
          salesByMethod: nonCashSales,
        },
      });
      return;
    }

    const totals = await getShiftTotals(req.tenantId, id);
    // A closed shift shows the arqueo stored at close, not a recomputation.
    const expectedCash =
      shift.status === 'closed' && shift.expectedCash !== null
        ? Number(shift.expectedCash)
        : computeExpectedCash({ openingCash, ...totals });
    const [{ salesByMethod, ordersCount }, movements] = await Promise.all([
      getSalesByMethod(req.tenantId, id),
      prisma.cashMovement.findMany({
        where: { tenantId: req.tenantId, cashShiftId: id },
        include: { createdBy: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    res.json({
      data: {
        id: shift.id,
        shiftNumber: shift.shiftNumber,
        cashRegisterId: shift.cashRegisterId,
        cashRegister: shift.cashRegister,
        status: shift.status,
        openingCash,
        blindCount: false,
        cashSales: totals.paidCashSales,
        movementsIn: totals.movementsIn,
        movementsOut: totals.movementsOut,
        expectedCash,
        declaredCash: shift.declaredCash === null ? null : Number(shift.declaredCash),
        cashDifference: shift.cashDifference === null ? null : Number(shift.cashDifference),
        notes: shift.notes,
        openedAt: shift.openedAt,
        plannedEndAt: shift.plannedEndAt,
        closedAt: shift.closedAt,
        openedBy: shift.openedBy,
        closedBy: shift.closedBy,
        ordersCount,
        salesByMethod,
        movements: movements.map((m) => ({
          id: m.id,
          type: m.type,
          amount: Number(m.amount),
          reason: m.reason,
          createdAt: m.createdAt,
          createdBy: m.createdBy,
        })),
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

    // No amounts in the hint: terminals only learn that the shift ended and re-read what they may see.
    publishHint({
      tenantId: req.tenantId,
      type: 'shift-closed',
      audience: SHIFT_AUDIENCE,
      actorId: req.profileId,
      data: { shiftId: id, shiftNumber: closed.shiftNumber },
    });
    res.json({ data: closed });
  },
);
