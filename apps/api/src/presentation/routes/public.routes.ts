import { Router, type Router as ExpressRouter } from 'express';
import { createWebOrderSchema, type CreateWebOrderInput } from '@tano/shared';
import { buildOrderItems, isTicketNumberConflict, nextTicketNumber } from '../../application/order-builder.js';
import { buildWhatsAppMessage } from '../../domain/whatsapp-message.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { publicOrderLimiter } from '../middlewares/rate-limiter.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const publicRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/public/menu/{slug}:
 *   get:
 *     tags:
 *       - Public
 *     summary: Public menu of a business (available products grouped by category)
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Menu
 *       404:
 *         description: Unknown business or cancelled subscription
 */
publicRouter.get('/menu/:slug', async (req, res) => {
  const slug = String(req.params.slug).toLowerCase();
  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { id: true, businessName: true, slug: true, whatsappNumber: true, subscriptionStatus: true },
  });
  if (!tenant || tenant.subscriptionStatus === 'cancelled') {
    throw new AppError(404, 'Menu not found');
  }

  const categories = await prisma.category.findMany({
    where: { tenantId: tenant.id, products: { some: { isAvailable: true } } },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      products: {
        where: { isAvailable: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, description: true, price: true, imageUrl: true },
      },
    },
  });

  res.json({
    data: {
      business: {
        name: tenant.businessName,
        slug: tenant.slug,
        canOrder: tenant.whatsappNumber !== null,
        ...(tenant.whatsappNumber !== null && { whatsappNumber: tenant.whatsappNumber }),
      },
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        products: c.products.map((p) => ({ ...p, price: Number(p.price) })),
      })),
    },
  });
});

/**
 * @openapi
 * /api/public/menu/{slug}/orders:
 *   post:
 *     tags:
 *       - Public
 *     summary: Place a web order (saved as pending) and get the WhatsApp URL to send it
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [customerName, customerPhone, fulfillment, items]
 *             properties:
 *               customerName: { type: string, example: "Ana" }
 *               customerPhone: { type: string, example: "+54 9 11 5555-1234" }
 *               fulfillment: { type: string, enum: [pickup, delivery] }
 *               deliveryAddress: { type: string }
 *               customerNote: { type: string }
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     productId: { type: integer }
 *                     quantity: { type: integer }
 *                     note: { type: string }
 *     responses:
 *       201:
 *         description: Order saved; returns id, ticketNumber, totalAmount and whatsappUrl
 *       400:
 *         description: Validation error or unavailable product
 *       404:
 *         description: Unknown business or cancelled subscription
 *       409:
 *         description: The business does not receive online orders (ORDERING_DISABLED)
 *       429:
 *         description: Too many orders from this IP (RATE_LIMITED)
 *       503:
 *         description: Ticket number conflict persisted after retries (ORDER_RETRY)
 */
publicRouter.post('/menu/:slug/orders', publicOrderLimiter, validateRequest(createWebOrderSchema), async (req, res) => {
  const slug = String(req.params.slug).toLowerCase();
  const input = req.body as CreateWebOrderInput;

  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { id: true, whatsappNumber: true, subscriptionStatus: true },
  });
  if (!tenant || tenant.subscriptionStatus === 'cancelled') {
    throw new AppError(404, 'Menu not found');
  }
  const whatsappNumber = tenant.whatsappNumber;
  if (!whatsappNumber) {
    throw new AppError(409, 'This business does not receive online orders', 'ORDERING_DISABLED');
  }

  const createOrder = () =>
    prisma.$transaction(async (tx) => {
      const { data: itemsData, totalAmount } = await buildOrderItems(tx, tenant.id, input.items);
      const ticketNumber = await nextTicketNumber(tx, tenant.id);
      return tx.order.create({
        data: {
          tenantId: tenant.id,
          ticketNumber,
          channel: 'web',
          status: 'pending',
          totalAmount,
          fulfillment: input.fulfillment,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          deliveryAddress: input.fulfillment === 'delivery' ? input.deliveryAddress : null,
          customerNote: input.customerNote || null,
          items: { create: itemsData },
        },
        include: { items: true },
      });
    });

  // Concurrent orders can pick the same ticket number: retry the whole transaction with a small jitter.
  const MAX_ATTEMPTS = 3;
  let order: Awaited<ReturnType<typeof createOrder>> | undefined;
  for (let attempt = 1; !order; attempt++) {
    try {
      order = await createOrder();
    } catch (err) {
      if (!isTicketNumberConflict(err)) throw err;
      if (attempt >= MAX_ATTEMPTS) {
        throw new AppError(503, 'Could not place the order right now. Please try again.', 'ORDER_RETRY');
      }
      await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 80));
    }
  }

  const message = buildWhatsAppMessage({
    ticketNumber: order.ticketNumber,
    items: order.items.map((i) => ({ quantity: i.quantity, name: i.productNameSnapshot, note: i.note })),
    totalAmount: Number(order.totalAmount),
    fulfillment: input.fulfillment,
    deliveryAddress: order.deliveryAddress,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerNote: order.customerNote,
  });

  res.status(201).json({
    data: {
      id: order.id,
      ticketNumber: order.ticketNumber,
      totalAmount: Number(order.totalAmount),
      whatsappUrl: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`,
    },
  });
});
