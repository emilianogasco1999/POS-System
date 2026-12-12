import { Router, type Router as ExpressRouter } from 'express';
import { syncPayment } from '../../application/qr-payments.js';
import { PaymentGatewayError } from '../../application/payment-gateway.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { loadTenantMercadoPagoCredentials } from '../../infrastructure/mercadopago/credentials.js';
import { verifyMercadoPagoSignature } from '../../infrastructure/mercadopago/webhook-signature.js';
import { AppError } from '../middlewares/error-handler.js';

export const webhooksRouter: ExpressRouter = Router();

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function queryString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/**
 * @openapi
 * /api/webhooks/mercadopago:
 *   post:
 *     tags: [Webhooks]
 *     summary: "Mercado Pago notification (public). The payload is never trusted: the order is re-read from Mercado Pago."
 *     parameters:
 *       - in: query
 *         name: tenant
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Processed, duplicate or unknown order }
 *       401: { description: Invalid x-signature }
 *       404: { description: Unknown tenant }
 *       503: { description: Mercado Pago unavailable; it will retry }
 */
webhooksRouter.post('/mercadopago', async (req, res) => {
  const slug = queryString(req.query.tenant);
  const tenant = slug
    ? await prisma.tenant.findUnique({ where: { slug }, select: { id: true } })
    : null;
  if (!tenant) throw new AppError(404, 'Tenant not found');

  const body = (req.body ?? {}) as { type?: unknown; action?: unknown; data?: { id?: unknown } };
  const bodyId = body.data?.id !== undefined && body.data.id !== null ? String(body.data.id) : undefined;
  // Mercado Pago signs the id it sends in the query string; the body carries the same value.
  const dataId = queryString(req.query['data.id']) ?? bodyId;

  const creds = await loadTenantMercadoPagoCredentials(tenant.id);
  if (creds?.webhookSecret) {
    const valid = verifyMercadoPagoSignature({
      signatureHeader: header(req.headers['x-signature']),
      requestId: header(req.headers['x-request-id']),
      dataId,
      secret: creds.webhookSecret,
    });
    if (!valid) throw new AppError(401, 'Invalid signature');
  }

  const isOrderEvent = body.type === 'order' || (typeof body.action === 'string' && body.action.startsWith('order.'));
  if (!creds || !isOrderEvent || !dataId) {
    console.info('[mercadopago] webhook ignored (not a linked order notification)');
    res.status(200).json({ received: true });
    return;
  }

  const payment = await prisma.payment.findFirst({ where: { tenantId: tenant.id, mpOrderId: dataId } });
  if (!payment) {
    console.info(`[mercadopago] webhook for unknown order ${dataId}`);
    res.status(200).json({ received: true });
    return;
  }

  try {
    await syncPayment(payment, { strict: true });
  } catch (err) {
    if (err instanceof PaymentGatewayError && err.code === 'UNAVAILABLE') {
      throw new AppError(503, 'Mercado Pago is unavailable; retry later');
    }
    // Any other gateway answer (bad token, order gone) will not improve on a retry.
    if (err instanceof PaymentGatewayError) {
      console.warn(`[mercadopago] webhook could not sync payment ${payment.id}: ${err.code}`);
    } else {
      throw err;
    }
  }
  res.status(200).json({ received: true });
});
