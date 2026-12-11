import { Router, type Router as ExpressRouter } from 'express';
import { Prisma } from '@prisma/client';
import {
  addOrderItemsSchema,
  createOrderSchema,
  EDITABLE_ORDER_STATUS,
  voidOrderSchema,
} from '@tano/shared';
import { canVoidOrder, normalizeItemNote } from '../../domain/order.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission, requirePermissionOrPin } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const ordersRouter: ExpressRouter = Router();

const orderInclude = {
  cashRegister: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  cancelledBy: { select: { id: true, name: true } },
  authorizedBy: { select: { id: true, name: true } },
  items: true,
} as const;

/**
 * Prices the requested items from the tenant's available products and freezes
 * name and price snapshots. Throws 400 if a product is missing or paused.
 */
async function buildOrderItems(
  tx: Prisma.TransactionClient,
  tenantId: number,
  items: Array<{ productId: number; quantity: number; note?: string | null }>,
) {
  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await tx.product.findMany({
    where: { tenantId, id: { in: productIds }, isAvailable: true },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  let totalAmount = 0;
  const data = items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new AppError(400, `Product #${item.productId} is unavailable or does not exist`);
    }
    const unitPrice = Number(product.price);
    const subtotal = unitPrice * item.quantity;
    totalAmount += subtotal;

    return {
      tenantId,
      productId: product.id,
      productNameSnapshot: product.name,
      unitPrice,
      quantity: item.quantity,
      subtotal,
      note: normalizeItemNote(item.note),
    };
  });

  return { data, totalAmount };
}

/**
 * @openapi
 * /api/orders:
 *   get:
 *     tags: [Orders]
 *     summary: List recent orders with ticket items
 *     responses:
 *       200:
 *         description: Orders list
 */
ordersRouter.get('/', requirePermission('orders.create', 'orders.reprint', 'orders.void'), async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { tenantId: req.tenantId },
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  res.json({ data: orders });
});

/**
 * @openapi
 * /api/orders:
 *   post:
 *     tags: [Orders]
 *     summary: Create a counter sale paid on the spot (status paid) with a correlative ticket number
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [cashRegisterId, cashShiftId, paymentMethod, items]
 *             properties:
 *               cashRegisterId: { type: integer, example: 1 }
 *               cashShiftId: { type: integer, example: 1 }
 *               paymentMethod: { type: string, enum: [cash, transfer, card, qr], example: "cash" }
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     productId: { type: integer, example: 1 }
 *                     quantity: { type: integer, example: 2 }
 *     responses:
 *       201:
 *         description: Order created with frozen item snapshots and ticket number
 */
ordersRouter.post(
  '/',
  requirePermission('orders.create'),
  validateRequest(createOrderSchema),
  async (req, res) => {
  const { cashRegisterId, cashShiftId, paymentMethod, items } = req.body as {
    cashRegisterId: number;
    cashShiftId: number;
    paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
    items: Array<{ productId: number; quantity: number; note?: string | null }>;
  };

  const createdOrder = await prisma.$transaction(async (tx) => {
    const shift = await tx.cashShift.findFirst({
      where: { id: cashShiftId, tenantId: req.tenantId, cashRegisterId, status: 'open' },
    });
    if (!shift) {
      throw new AppError(400, 'An open cash shift is required for this cash register');
    }

    const { data: orderItemsData, totalAmount } = await buildOrderItems(tx, req.tenantId, items);

    const lastOrder = await tx.order.findFirst({
      where: { tenantId: req.tenantId },
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true },
    });
    const nextTicketNumber = (lastOrder?.ticketNumber ?? 0) + 1;

    return tx.order.create({
      data: {
        tenantId: req.tenantId,
        cashRegisterId,
        cashShiftId,
        createdById: req.profileId!,
        ticketNumber: nextTicketNumber,
        paymentMethod,
        totalAmount,
        status: 'paid',
        items: { create: orderItemsData },
      },
      include: orderInclude,
    });
  });

  res.status(201).json({ data: createdOrder });
});

/**
 * @openapi
 * /api/orders/{id}/items:
 *   post:
 *     tags: [Orders]
 *     summary: Adds items to an open or pending order
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       201:
 *         description: Items added; returns the updated order
 *       404:
 *         description: Order not found
 *       409:
 *         description: The order is paid or cancelled, or its cash shift is closed
 */
ordersRouter.post(
  '/:id/items',
  requirePermission('orders.create'),
  validateRequest(addOrderItemsSchema),
  async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid order ID');
  const { items } = req.body as {
    items: Array<{ productId: number; quantity: number; note?: string | null }>;
  };

  const updated = await prisma.$transaction(async (tx) => {
    // Resolve the order first so a missing or foreign order is a 404 regardless of the products sent.
    const order = await tx.order.findFirst({
      where: { id, tenantId: req.tenantId },
      select: { status: true, cashShift: { select: { status: true } } },
    });
    if (!order) throw new AppError(404, 'Order not found');
    if (!(EDITABLE_ORDER_STATUS as readonly string[]).includes(order.status)) {
      throw new AppError(409, `Order is ${order.status} and no longer accepts items`);
    }
    if (order.cashShift?.status !== 'open') {
      throw new AppError(409, 'The cash shift of this order is closed');
    }

    const { data, totalAmount } = await buildOrderItems(tx, req.tenantId, items);

    // Conditional update: the status and shift checks and the total change happen in one statement,
    // so an order paid, cancelled or whose shift is closed by a concurrent request cannot receive items.
    const { count } = await tx.order.updateMany({
      where: {
        id,
        tenantId: req.tenantId,
        status: { in: [...EDITABLE_ORDER_STATUS] },
        cashShift: { status: 'open' },
      },
      data: { totalAmount: { increment: totalAmount } },
    });
    if (count === 0) {
      throw new AppError(409, 'Order can no longer accept items (its status or cash shift changed)');
    }

    await tx.orderItem.createMany({ data: data.map((item) => ({ ...item, orderId: id })) });
    return tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
  });

  res.status(201).json({ data: updated });
});

/**
 * @openapi
 * /api/orders/{id}/void:
 *   post:
 *     tags: [Orders]
 *     summary: Voids an order in an open shift (requires orders.void or supervisor PIN)
 *     responses:
 *       200:
 *         description: Order voided
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Order not found
 *       409:
 *         description: Order already cancelled or shift closed
 */
ordersRouter.post(
  '/:id/void',
  validateRequest(voidOrderSchema),
  requirePermissionOrPin('orders.void'),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid order ID');
    const { reason } = req.body as { reason?: string | null };

    const voided = await prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id, tenantId: req.tenantId },
        select: { status: true, cashShift: { select: { status: true } } },
      });
      if (!existing) throw new AppError(404, 'Order not found');

      if (!existing.cashShift) throw new AppError(409, 'Order has no cash shift yet');
      const check = canVoidOrder({
        status: existing.status,
        cashShiftStatus: existing.cashShift.status,
      });
      if (!check.ok) throw new AppError(409, check.reason);

      const { count } = await tx.order.updateMany({
        where: {
          id,
          tenantId: req.tenantId,
          status: { in: ['open', 'paid'] },
          cashShift: { status: 'open' },
        },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelledById: req.profileId!,
          authorizedById: req.authorizedById,
          cancelReason: normalizeItemNote(reason),
        },
      });
      if (count === 0) {
        throw new AppError(409, 'Order can no longer be voided');
      }

      return tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
    });

    res.json({ data: voided });
  },
);
