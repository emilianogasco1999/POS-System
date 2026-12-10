import { Router, type Router as ExpressRouter } from 'express';
import { createOrderSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const ordersRouter: ExpressRouter = Router();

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
ordersRouter.get('/', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { tenantId: req.tenantId },
    include: {
      bar: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      items: true,
    },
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
 *     summary: Create a completed order and generate correlative ticket number
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [barId, cashShiftId, paymentMethod, items]
 *             properties:
 *               barId: { type: integer, example: 1 }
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
ordersRouter.post('/', validateRequest(createOrderSchema), async (req, res) => {
  const { barId, cashShiftId, paymentMethod, items } = req.body as {
    barId: number;
    cashShiftId: number;
    paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
    items: Array<{ productId: number; quantity: number }>;
  };

  const createdOrder = await prisma.$transaction(async (tx) => {
    const shift = await tx.cashShift.findFirst({
      where: { id: cashShiftId, tenantId: req.tenantId, barId, status: 'open' },
    });
    if (!shift) {
      throw new AppError(400, 'An open cash shift is required for this bar');
    }

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await tx.product.findMany({
      where: { tenantId: req.tenantId, id: { in: productIds }, isAvailable: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let totalAmount = 0;
    const orderItemsData = items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new AppError(400, `Product #${item.productId} is unavailable or does not exist`);
      }
      const unitPrice = Number(product.price);
      const subtotal = unitPrice * item.quantity;
      totalAmount += subtotal;

      return {
        tenantId: req.tenantId,
        productId: product.id,
        productNameSnapshot: product.name,
        unitPrice,
        quantity: item.quantity,
        subtotal,
      };
    });

    const lastOrder = await tx.order.findFirst({
      where: { tenantId: req.tenantId },
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true },
    });
    const nextTicketNumber = (lastOrder?.ticketNumber ?? 0) + 1;

    return tx.order.create({
      data: {
        tenantId: req.tenantId,
        barId,
        cashShiftId,
        createdById: req.profileId!,
        ticketNumber: nextTicketNumber,
        paymentMethod,
        totalAmount,
        status: 'completed',
        items: { create: orderItemsData },
      },
      include: {
        bar: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        items: true,
      },
    });
  });

  res.status(201).json({ data: createdOrder });
});
