import { Router, type Router as ExpressRouter } from 'express';
import {
  acceptIncomingOrderSchema,
  chargeIncomingOrderSchema,
  listIncomingOrdersQuerySchema,
  rejectIncomingOrderSchema,
} from '@tano/shared';
import { normalizeItemNote } from '../../domain/order.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const webOrdersRouter: ExpressRouter = Router();

const webOrderInclude = {
  cashRegister: { select: { id: true, name: true } },
  items: true,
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
  validateRequest(chargeIncomingOrderSchema),
  async (req, res) => {
    const id = parseId(req.params.id);
    const { paymentMethod, cashReceived } = req.body as {
      paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
      cashReceived?: number;
    };

    const paid = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, tenantId: req.tenantId, channel: 'web' },
        select: { status: true, totalAmount: true },
      });
      if (!order) throw new AppError(404, 'Order not found');
      if (order.status !== 'open') {
        throw new AppError(409, `Order is ${order.status} and cannot be charged`);
      }
      // Same rule the POS applies to counter sales: cash received must cover the total.
      if (
        paymentMethod === 'cash' &&
        cashReceived !== undefined &&
        cashReceived < Number(order.totalAmount)
      ) {
        throw new AppError(400, 'Cash received is lower than the order total');
      }

      const { count } = await tx.order.updateMany({
        where: {
          id,
          tenantId: req.tenantId,
          channel: 'web',
          status: 'open',
          cashShift: { status: 'open' },
        },
        data: { status: 'paid', paymentMethod },
      });
      if (count === 0) {
        throw new AppError(409, 'The order can no longer be charged (its cash shift is closed)');
      }
      return tx.order.findUniqueOrThrow({ where: { id }, include: webOrderInclude });
    });

    res.json({ data: paid });
  },
);
