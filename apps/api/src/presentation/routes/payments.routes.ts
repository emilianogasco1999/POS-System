import { Router, type Router as ExpressRouter } from 'express';
import {
  cancelQrAttempt,
  findPayment,
  PaymentAlreadyApprovedError,
  syncPayment,
  toPaymentView,
} from '../../application/qr-payments.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';

export const paymentsRouter: ExpressRouter = Router();

function parseId(raw: unknown): number {
  const id = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid payment ID');
  return id;
}

/**
 * @openapi
 * /api/payments/{id}:
 *   get:
 *     tags: [Payments]
 *     summary: State of a Mercado Pago QR attempt; a pending one is synced with Mercado Pago first
 *     responses:
 *       200:
 *         description: "{ data: { id, orderId, status, amount, qrData, expiresAt, approvedAt } }"
 *       404: { description: Payment not found }
 */
paymentsRouter.get('/:id', requirePermission('orders.create'), async (req, res) => {
  const payment = await findPayment(req.tenantId, parseId(req.params.id));
  // A gateway outage keeps the attempt pending: the poll must not fail.
  const synced = await syncPayment(payment);
  res.json({ data: toPaymentView(synced) });
});

/**
 * @openapi
 * /api/payments/{id}/cancel:
 *   post:
 *     tags: [Payments]
 *     summary: Cancels a pending QR attempt so the order can be charged another way
 *     responses:
 *       200: { description: Attempt cancelled (or already expired/cancelled) }
 *       404: { description: Payment not found }
 *       409: { description: "PAYMENT_ALREADY_APPROVED: the customer paid first; data holds the approved payment" }
 */
paymentsRouter.post('/:id/cancel', requirePermission('orders.create'), async (req, res) => {
  try {
    const payment = await cancelQrAttempt(req.tenantId, parseId(req.params.id));
    res.json({ data: toPaymentView(payment) });
  } catch (err) {
    if (err instanceof PaymentAlreadyApprovedError) {
      res.status(409).json({ error: err.message, code: err.code, data: toPaymentView(err.payment) });
      return;
    }
    throw err;
  }
});
