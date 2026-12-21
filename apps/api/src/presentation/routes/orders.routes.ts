import { CAJA_AUDIENCE, KDS_AUDIENCE, VOID_AUDIENCE, publishHint } from '../../application/realtime-events.js';
import { hintOnWrite } from '../middlewares/realtime-hints.js';
import { Router, type Response, type Router as ExpressRouter } from 'express';
import {
  addOrderItemsSchema,
  chargeOrderSchema,
  createOrderSchema,
  EDITABLE_ORDER_STATUS,
  voidOrderSchema,
  type PaymentMethod,
} from '@tano/shared';
import { buildOrderItems, nextTicketNumber } from '../../application/order-builder.js';
import { ensureNoSplits } from '../../application/table-splits.js';
import {
  chargeOpenOrder,
  createQrAttempt,
  ensureNoPayableAttempts,
  hasPendingAttempt,
  lockOrder,
  PaymentAlreadyApprovedError,
  paymentInProgressError,
  toPaymentView,
} from '../../application/qr-payments.js';
import { canVoidOrder, normalizeItemNote } from '../../domain/order.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requireCajaAccess, requirePermission, requirePermissionOrPin } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const ordersRouter: ExpressRouter = Router();

// Sales, edits, voids and charges change what the KDS screens and Caja tracking show.
ordersRouter.use(hintOnWrite('kds-changed', KDS_AUDIENCE));
ordersRouter.use(hintOnWrite('caja-orders-changed', CAJA_AUDIENCE));

/** 409 carrying the approved payment, so the client can show the sale as paid. */
function sendAlreadyApproved(res: Response, err: PaymentAlreadyApprovedError): void {
  res.status(409).json({ error: err.message, code: err.code, data: toPaymentView(err.payment) });
}

const orderInclude = {
  cashRegister: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  table: { select: { id: true, name: true } },
  cancelledBy: { select: { id: true, name: true } },
  authorizedBy: { select: { id: true, name: true } },
  items: {
    orderBy: { id: 'asc' },
    include: {
      pickedUpBy: { select: { id: true, name: true } },
      deliveredBy: { select: { id: true, name: true } },
    },
  },
} as const;

/**
 * @openapi
 * /api/orders:
 *   get:
 *     tags: [Orders]
 *     summary: List recent orders with ticket items (?status=open lists the comandas waiting to be charged)
 *     responses:
 *       200:
 *         description: Orders list
 */
ordersRouter.get('/', requirePermission('orders.create', 'orders.reprint', 'orders.void'), async (req, res) => {
  // ?status=open lists the comandas waiting to be charged, oldest first, without the recent-sales cut.
  const onlyOpen = req.query.status === 'open';
  const orders = await prisma.order.findMany({
    // Pending web orders live in the inbox, not in the POS sales list.
    where: {
      tenantId: req.tenantId,
      NOT: { channel: 'web', status: 'pending' },
      // A QR sale waiting for its payment is also `open`, but it is not a comanda.
      ...(onlyOpen
        ? { status: 'open', channel: 'pos', tableId: null, accountName: null, paymentMethod: { not: 'mp_qr' } }
        : {}),
    },
    include: orderInclude,
    orderBy: { createdAt: onlyOpen ? 'asc' : 'desc' },
    take: onlyOpen ? 200 : 50,
  });

  res.json({ data: orders });
});

/**
 * @openapi
 * /api/orders:
 *   post:
 *     tags: [Orders]
 *     summary: Create a counter sale with a correlative ticket number (paid on the spot, or open when paymentMethod is mp_qr or deferPayment is true)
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
 *               paymentMethod: { type: string, enum: [cash, transfer, card, qr, mp_qr], example: "cash" }
 *               deferPayment: { type: boolean, description: "Keeps the sale open as a comanda charged later; customerName (e.g. Mesa 4) is then required", example: false }
 *               customerName: { type: string, example: "Mesa 4" }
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
 *       403:
 *         description: The operator cannot operate Caja (needs orders.create plus cash.open or cash.close)
 */
ordersRouter.post(
  '/',
  requireCajaAccess,
  validateRequest(createOrderSchema),
  async (req, res) => {
  const { cashRegisterId, cashShiftId, paymentMethod, customerName, deferPayment, items } = req.body as {
    cashRegisterId: number;
    cashShiftId: number;
    paymentMethod: PaymentMethod;
    customerName?: string | null;
    deferPayment: boolean;
    items: Array<{ productId: number; quantity: number; note?: string | null }>;
  };
  const normalizedCustomerName = customerName?.trim() ? customerName.trim() : null;

  const createdOrder = await prisma.$transaction(async (tx) => {
    const shift = await tx.cashShift.findFirst({
      where: { id: cashShiftId, tenantId: req.tenantId, cashRegisterId, status: 'open' },
    });
    if (!shift) {
      throw new AppError(400, 'An open cash shift is required for this cash register');
    }

    const { data: orderItemsData, totalAmount } = await buildOrderItems(tx, req.tenantId, items, {
      addedById: req.profileId ?? null,
    });

    const ticketNumber = await nextTicketNumber(tx, req.tenantId);

    return tx.order.create({
      data: {
        tenantId: req.tenantId,
        cashRegisterId,
        cashShiftId,
        createdById: req.profileId!,
        ticketNumber,
        paymentMethod,
        customerName: normalizedCustomerName,
        totalAmount,
        // A Mercado Pago QR sale is only paid once the buyer's payment is approved; a comanda, once charged.
        status: paymentMethod === 'mp_qr' || deferPayment ? 'open' : 'paid',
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
    await lockOrder(tx, req.tenantId, id);
    // Resolve the order first so a missing or foreign order is a 404 regardless of the products sent.
    const order = await tx.order.findFirst({
      where: { id, tenantId: req.tenantId },
      select: { status: true, tableId: true, accountName: true, cashShift: { select: { status: true } } },
    });
    if (!order) throw new AppError(404, 'Order not found');
    if (!(EDITABLE_ORDER_STATUS as readonly string[]).includes(order.status)) {
      throw new AppError(409, `Order is ${order.status} and no longer accepts items`);
    }
    // An open table or named account has no shift until it is charged; anything else needs an open shift.
    const isTableOrder = order.tableId !== null || order.accountName !== null;
    const shiftOk = order.cashShift ? order.cashShift.status === 'open' : isTableOrder;
    if (!shiftOk) {
      throw new AppError(409, 'The cash shift of this order is closed');
    }
    // A QR on screen carries the old total: the buyer could pay it and the sale would be short.
    if (await hasPendingAttempt(tx, req.tenantId, id)) throw paymentInProgressError();
    // Split parts were priced on the current total; new items would leave them short.
    await ensureNoSplits(tx, req.tenantId, id);

    // Table and account items wait as drafts until the waiter confirms the order.
    const { data, totalAmount } = await buildOrderItems(tx, req.tenantId, items, {
      prepStatus: isTableOrder ? 'draft' : 'pending',
      addedById: req.profileId ?? null,
    });

    // Conditional update: the status and shift checks and the total change happen in one statement,
    // so an order paid, cancelled or whose shift is closed by a concurrent request cannot receive items.
    const { count } = await tx.order.updateMany({
      where: {
        id,
        tenantId: req.tenantId,
        status: { in: [...EDITABLE_ORDER_STATUS] },
        OR: [
          { cashShift: { status: 'open' } },
          { cashShiftId: null, OR: [{ tableId: { not: null } }, { accountName: { not: null } }] },
        ],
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

    // An open order may have a QR the buyer could still pay: end it at the gateway before voiding.
    try {
      const current = await prisma.order.findFirst({ where: { id, tenantId: req.tenantId }, select: { status: true } });
      if (current?.status === 'open') await ensureNoPayableAttempts(req.tenantId, id);
    } catch (err) {
      if (err instanceof PaymentAlreadyApprovedError) {
        sendAlreadyApproved(res, err);
        return;
      }
      throw err;
    }

    const voided = await prisma.$transaction(async (tx) => {
      await lockOrder(tx, req.tenantId, id);
      const existing = await tx.order.findFirst({
        where: { id, tenantId: req.tenantId },
        select: {
          status: true,
          channel: true,
          tableId: true,
          accountName: true,
          cashShift: { select: { status: true } },
        },
      });
      if (!existing) throw new AppError(404, 'Order not found');

      // An open table/account order has no shift until it is charged: it can be cancelled without one
      // (frees the table) as long as no part of a split bill was collected.
      const isTableOrder = existing.channel === 'pos' && (existing.tableId !== null || existing.accountName !== null);
      const noShiftVoid = !existing.cashShift && isTableOrder && existing.status === 'open';
      if (!existing.cashShift && !noShiftVoid) throw new AppError(409, 'Order has no cash shift yet');
      if (isTableOrder && (await tx.orderSplit.count({ where: { orderId: id, status: 'paid' } })) > 0) {
        throw new AppError(409, 'Ya hay partes cobradas: no se puede anular la cuenta', 'SPLIT_PARTS_PAID');
      }
      // A QR created after the cancel step above would still be payable.
      if (existing.status === 'open' && (await hasPendingAttempt(tx, req.tenantId, id))) {
        throw paymentInProgressError();
      }
      if (!noShiftVoid) {
        const check = canVoidOrder({
          status: existing.status,
          cashShiftStatus: existing.cashShift!.status,
        });
        if (!check.ok) throw new AppError(409, check.reason);
      }

      const { count } = await tx.order.updateMany({
        where: {
          id,
          tenantId: req.tenantId,
          ...(noShiftVoid
            ? { status: 'open', cashShiftId: null }
            : { status: { in: ['open', 'paid'] }, cashShift: { status: 'open' } }),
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

    publishHint({
      tenantId: req.tenantId,
      type: 'order-voided',
      audience: VOID_AUDIENCE,
      actorId: req.profileId,
      data: { orderId: voided.id, ticketNumber: voided.ticketNumber },
    });
    res.json({ data: voided });
  },
);

/**
 * @openapi
 * /api/orders/{id}/mp-qr:
 *   post:
 *     tags: [Orders]
 *     summary: Creates (or returns the live) Mercado Pago QR attempt of an open order
 *     responses:
 *       201:
 *         description: "{ data: { id, orderId, status: pending, amount, qrData, expiresAt } }"
 *       404: { description: Order not found }
 *       409: { description: "Order not open, shift closed, or MP_NOT_LINKED" }
 */
ordersRouter.post('/:id/mp-qr', requirePermission('orders.create'), async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid order ID');
  const { payment } = await createQrAttempt(req.tenantId, id);
  res.status(201).json({ data: toPaymentView(payment) });
});

/**
 * @openapi
 * /api/orders/{id}/charge:
 *   post:
 *     tags: [Orders]
 *     summary: Charges an open order with a manual method (open -> paid) while its shift is open
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [paymentMethod]
 *             properties:
 *               paymentMethod: { type: string, enum: [cash, transfer, card, qr] }
 *               cashReceived: { type: number }
 *     responses:
 *       200: { description: Order paid }
 *       400: { description: Cash received is lower than the total, or mp_qr requested }
 *       404: { description: Order not found }
 *       409: { description: Order not open, or its cash shift is closed }
 */
ordersRouter.post(
  '/:id/charge',
  requirePermission('orders.create'),
  validateRequest(chargeOrderSchema),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid order ID');
    const { paymentMethod, cashReceived } = req.body as {
      paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
      cashReceived?: number;
    };
    try {
      const paid = await chargeOpenOrder({ tenantId: req.tenantId, orderId: id, paymentMethod, cashReceived });
      res.json({ data: paid });
    } catch (err) {
      if (err instanceof PaymentAlreadyApprovedError) {
        sendAlreadyApproved(res, err);
        return;
      }
      throw err;
    }
  },
);
