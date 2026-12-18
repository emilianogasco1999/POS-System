import { Router, type Router as ExpressRouter } from 'express';
import { contactRequestSchema, createWebOrderSchema, type ContactRequestInput, type CreateWebOrderInput } from '@tano/shared';
import { buildOrderItems, isTicketNumberConflict, nextTicketNumber } from '../../application/order-builder.js';
import { MailerError } from '../../application/mailer.js';
import { buildContactBody, buildContactSubject } from '../../domain/contact-email.js';
import { buildWhatsAppMessage } from '../../domain/whatsapp-message.js';
import { env } from '../../config/env.js';
import { getMailer } from '../../infrastructure/mailer-registry.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { contactLimiter, publicOrderLimiter } from '../middlewares/rate-limiter.js';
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
      const cashPaidWith =
        input.paymentMethod === 'cash' && input.cashPaidWith != null ? input.cashPaidWith : null;
      if (cashPaidWith !== null && cashPaidWith < Number(totalAmount)) {
        throw new AppError(400, 'El monto en efectivo debe cubrir el total del pedido');
      }
      const ticketNumber = await nextTicketNumber(tx, tenant.id);
      return tx.order.create({
        data: {
          tenantId: tenant.id,
          ticketNumber,
          channel: 'web',
          status: 'pending',
          paymentMethod: input.paymentMethod,
          cashPaidWith,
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
    paymentMethod: input.paymentMethod,
    cashPaidWith: order.cashPaidWith != null ? Number(order.cashPaidWith) : null,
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

/**
 * @openapi
 * /api/public/contact:
 *   post:
 *     tags:
 *       - Public
 *     summary: Landing page contact request (demo or hiring), sent by email to the Tano team
 *     responses:
 *       200:
 *         description: Request sent
 *       400:
 *         description: Validation failed
 *       429:
 *         description: Too many requests from this IP
 *       502:
 *         description: The email provider failed or refused the message
 *       503:
 *         description: Email delivery is not configured
 */
publicRouter.post('/contact', contactLimiter, validateRequest(contactRequestSchema), async (req, res) => {
  const input = req.body as ContactRequestInput;

  // Honeypot: bots fill the hidden field. Answer as if it worked so they learn nothing.
  if (input.website) {
    res.json({ data: { sent: true } });
    return;
  }

  try {
    await getMailer().send({
      to: env.CONTACT_TO_EMAIL,
      subject: buildContactSubject(input),
      text: buildContactBody(input),
      replyTo: input.email,
    });
  } catch (err) {
    if (!(err instanceof MailerError)) throw err;
    if (err.code === 'NOT_CONFIGURED') {
      throw new AppError(503, 'Contact requests are not available right now', 'CONTACT_UNAVAILABLE');
    }
    console.error('Contact email failed:', err.code, err.message);
    throw new AppError(502, 'We could not send your request. Please try again.', 'CONTACT_SEND_FAILED');
  }

  res.json({ data: { sent: true } });
});
