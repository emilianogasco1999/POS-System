import { Router, type Router as ExpressRouter } from 'express';
import type { Prisma } from '@prisma/client';
import { CAJA_AUDIENCE, KDS_AUDIENCE } from '../../application/realtime-events.js';
import { hintOnWrite } from '../middlewares/realtime-hints.js';
import {
  acceptIncomingOrderSchema,
  chargeOrderSchema,
  listIncomingOrdersQuerySchema,
  listWebOrderHistoryQuerySchema,
  rejectIncomingOrderSchema,
  updateIncomingOrderItemsSchema,
  type WebOrderHistoryStatus,
} from '@tano/shared';
import { businessDayRange } from '../../domain/business-day.js';
import { buildOrderItems } from '../../application/order-builder.js';
import { chargeOpenOrder } from '../../application/qr-payments.js';
import { normalizeItemNote } from '../../domain/order.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const webOrdersRouter: ExpressRouter = Router();

webOrdersRouter.use(hintOnWrite('kds-changed', KDS_AUDIENCE));
webOrdersRouter.use(hintOnWrite('caja-orders-changed', CAJA_AUDIENCE));

const webOrderInclude = {
  cashRegister: { select: { id: true, name: true } },
  items: {
    orderBy: { id: 'asc' },
    include: {
      pickedUpBy: { select: { id: true, name: true } },
      deliveredBy: { select: { id: true, name: true } },
    },
  },
} as const;

function parseId(raw: unknown): number {
  const id = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid order ID');
  return id;
}

/**
 * @openapi
 * /api/web-orders:
 *   get:
 *     tags: [Web orders]
 *     summary: Incoming web orders (pending and accepted), newest first
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [pending, open] }
 *     responses:
 *       200:
 *         description: Web orders with items and customer data
 */
webOrdersRouter.get('/', requirePermission('web_orders.view'), async (req, res) => {
  const query = listIncomingOrdersQuerySchema.safeParse(req.query);
  if (!query.success) throw new AppError(400, 'Invalid status filter');

  const orders = await prisma.order.findMany({
    where: {
      tenantId: req.tenantId,
      channel: 'web',
      status: query.data.status ?? { in: ['pending', 'open'] },
    },
    include: webOrderInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  res.json({ data: orders });
});

/** Cancelled web orders: no shift means it was rejected while pending; a shift means a paid sale was voided. */
function webStatusOf(order: { status: string; cashShiftId: number | null }): WebOrderHistoryStatus {
  if (order.status === 'pending') return 'pending';
  if (order.status === 'open') return 'accepted';
  if (order.status === 'paid') return 'paid';
  return order.cashShiftId === null ? 'rejected' : 'voided';
}

function historyStateWhere(status: WebOrderHistoryStatus): Prisma.OrderWhereInput {
  switch (status) {
    case 'pending':
      return { status: 'pending' };
    case 'accepted':
      return { status: 'open' };
    case 'paid':
      return { status: 'paid' };
    case 'rejected':
      return { status: 'cancelled', cashShiftId: null };
    case 'voided':
      return { status: 'cancelled', cashShiftId: { not: null } };
  }
}

/**
 * @openapi
 * /api/web-orders/history:
 *   get:
 *     tags: [Web orders]
 *     summary: Every web order (any state), newest first, filtered and paginated
 *     parameters:
 *       - in: query
 *         name: fulfillment
 *         schema: { type: string, enum: [pickup, delivery] }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [pending, accepted, paid, rejected, voided] }
 *       - in: query
 *         name: from
 *         description: First business day (YYYY-MM-DD, 06:00 to 06:00)
 *         schema: { type: string }
 *       - in: query
 *         name: to
 *         description: Last business day (YYYY-MM-DD)
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, minimum: 1, maximum: 100 }
 *     responses:
 *       200:
 *         description: Web orders with items, a derived webStatus and pagination meta
 */
webOrdersRouter.get('/history', requirePermission('web_orders.view'), async (req, res) => {
  const query = listWebOrderHistoryQuerySchema.safeParse(req.query);
  if (!query.success) throw new AppError(400, 'Invalid history filters');
  const { fulfillment, status, from, to, page, pageSize } = query.data;

  const createdAt: Prisma.DateTimeFilter = {};
  if (from) createdAt.gte = businessDayRange(from).start;
  if (to) createdAt.lt = businessDayRange(to).end;

  const where: Prisma.OrderWhereInput = {
    tenantId: req.tenantId,
    channel: 'web',
    ...(fulfillment ? { fulfillment } : {}),
    ...(status ? historyStateWhere(status) : {}),
    ...(from || to ? { createdAt } : {}),
  };

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: webOrderInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  res.json({
    data: orders.map((order) => ({ ...order, webStatus: webStatusOf(order) })),
    meta: { total, page, pageSize },
  });
});

/**
 * @openapi
 * /api/web-orders/{id}/accept:
 *   post:
 *     tags: [Web orders]
 *     summary: Accepts a pending web order into the open shift of a cash register
 *     responses:
 *       200: { description: Order now open }
 *       404: { description: Order not found }
 *       409: { description: No open shift, or the order was already decided }
 */
webOrdersRouter.post(
  '/:id/accept',
  requirePermission('web_orders.decide'),
  validateRequest(acceptIncomingOrderSchema),
  async (req, res) => {
    const id = parseId(req.params.id);
    const { cashRegisterId } = req.body as { cashRegisterId: number };

    const accepted = await prisma.$transaction(async (tx) => {
      // Lock the shift row so accepting and closing the same shift serialize.
      const locked = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM cash_shifts
        WHERE tenant_id = ${req.tenantId} AND cash_register_id = ${cashRegisterId} AND status = 'open'
        FOR UPDATE`;
      const shift = locked[0];
      if (!shift) throw new AppError(409, 'This cash register has no open cash shift');

      const { count } = await tx.order.updateMany({
        where: { id, tenantId: req.tenantId, channel: 'web', status: 'pending' },
        data: {
          status: 'open',
          cashRegisterId,
          cashShiftId: shift.id,
          createdById: req.profileId!,
        },
      });
      if (count === 0) {
        const exists = await tx.order.findFirst({
          where: { id, tenantId: req.tenantId, channel: 'web' },
          select: { id: true },
        });
        if (!exists) throw new AppError(404, 'Order not found');
        throw new AppError(409, 'This order was already decided');
      }

      return tx.order.findUniqueOrThrow({ where: { id }, include: webOrderInclude });
    });

    res.json({ data: accepted });
  },
);

/**
 * @openapi
 * /api/web-orders/{id}/reject:
 *   post:
 *     tags: [Web orders]
 *     summary: Rejects a pending web order (status cancelled)
 *     responses:
 *       200: { description: Order cancelled }
 *       404: { description: Order not found }
 *       409: { description: The order was already decided }
 */
webOrdersRouter.post(
  '/:id/reject',
  requirePermission('web_orders.decide'),
  validateRequest(rejectIncomingOrderSchema),
  async (req, res) => {
    const id = parseId(req.params.id);
    const { reason } = req.body as { reason?: string | null };

    const rejected = await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, tenantId: req.tenantId, channel: 'web', status: 'pending' },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelledById: req.profileId!,
          cancelReason: normalizeItemNote(reason),
        },
      });
      if (count === 0) {
        const exists = await tx.order.findFirst({
          where: { id, tenantId: req.tenantId, channel: 'web' },
          select: { id: true },
        });
        if (!exists) throw new AppError(404, 'Order not found');
        throw new AppError(409, 'This order was already decided');
      }
      return tx.order.findUniqueOrThrow({ where: { id }, include: webOrderInclude });
    });

    res.json({ data: rejected });
  },
);

/**
 * @openapi
 * /api/web-orders/{id}/items:
 *   patch:
 *     tags: [Web orders]
 *     summary: Edits a pending or accepted web order (change or remove lines, add products) and recalculates the total
 *     responses:
 *       200: { description: Updated order }
 *       400: { description: Unknown or repeated line, or every line removed }
 *       404: { description: Order not found }
 *       409: { description: The order is no longer editable, or a Mercado Pago payment is pending }
 */
webOrdersRouter.patch(
  '/:id/items',
  requirePermission('web_orders.decide'),
  validateRequest(updateIncomingOrderItemsSchema),
  async (req, res) => {
    const id = parseId(req.params.id);
    const { items: edits, add } = req.body as {
      items: Array<{ id: number; quantity: number; note?: string | null }>;
      add: Array<{ productId: number; quantity: number; note?: string | null }>;
    };
    if (new Set(edits.map((e) => e.id)).size !== edits.length) {
      throw new AppError(400, 'Repeated order line');
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Lock the order so editing, accepting, rejecting and charging it serialize.
      const locked = await tx.$queryRaw<Array<{ id: number; status: string }>>`
        SELECT id, status FROM orders
        WHERE id = ${id} AND tenant_id = ${req.tenantId} AND channel = 'web'
        FOR UPDATE`;
      const order = locked[0];
      if (!order) throw new AppError(404, 'Order not found');
      if (order.status !== 'pending' && order.status !== 'open') {
        throw new AppError(409, 'This order can no longer be edited');
      }

      // A QR attempt already carries the old amount: editing now would charge the wrong total.
      const pendingPayment = await tx.payment.findFirst({
        where: { orderId: id, tenantId: req.tenantId, status: 'pending' },
        select: { id: true },
      });
      if (pendingPayment) {
        throw new AppError(409, 'This order has a pending Mercado Pago payment');
      }

      const lines = await tx.orderItem.findMany({ where: { orderId: id, tenantId: req.tenantId } });
      const byId = new Map(lines.map((line) => [line.id, line]));
      const editById = new Map(edits.map((e) => [e.id, e]));
      if (edits.some((e) => !byId.has(e.id))) throw new AppError(400, 'Unknown order line');

      let total = 0;
      let remaining = 0;
      for (const line of lines) {
        const edit = editById.get(line.id);
        const quantity = edit ? edit.quantity : line.quantity;
        if (quantity === 0) {
          await tx.orderItem.delete({ where: { id: line.id } });
          continue;
        }
        remaining += 1;
        const subtotal = Number(line.unitPrice) * quantity;
        total += subtotal;
        if (edit) {
          await tx.orderItem.update({
            where: { id: line.id },
            data: {
              quantity,
              subtotal,
              ...(edit.note !== undefined ? { note: normalizeItemNote(edit.note) } : {}),
            },
          });
        }
      }

      // New products are priced today (unlike existing lines, which keep what the customer saw)
      // and must be available; they join the kitchen/bar queue from now.
      if (add.length > 0) {
        const built = await buildOrderItems(tx, req.tenantId, add);
        await tx.orderItem.createMany({ data: built.data.map((line) => ({ ...line, orderId: id })) });
        total += built.totalAmount;
        remaining += built.data.length;
      }
      if (remaining === 0) {
        throw new AppError(400, 'An order needs at least one item: reject it instead');
      }

      await tx.order.update({ where: { id }, data: { totalAmount: total } });
      return tx.order.findUniqueOrThrow({ where: { id }, include: webOrderInclude });
    });

    res.json({ data: updated });
  },
);

/**
 * @openapi
 * /api/web-orders/{id}/charge:
 *   post:
 *     tags: [Web orders]
 *     summary: Charges an accepted web order (open -> paid) while its shift is open
 *     responses:
 *       200: { description: Order paid }
 *       400: { description: Cash received is lower than the total }
 *       404: { description: Order not found }
 *       409: { description: Order not open, or its cash shift is closed }
 */
webOrdersRouter.post(
  '/:id/charge',
  requirePermission('orders.create'),
  validateRequest(chargeOrderSchema),
  async (req, res) => {
    const id = parseId(req.params.id);
    const { paymentMethod, cashReceived } = req.body as {
      paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
      cashReceived?: number;
    };
    const paid = await chargeOpenOrder({
      tenantId: req.tenantId,
      orderId: id,
      paymentMethod,
      cashReceived,
      channel: 'web',
    });

    res.json({ data: paid });
  },
);
