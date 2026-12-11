import { Router, type Request, type Router as ExpressRouter } from 'express';
import { linkMercadoPagoSchema, type LinkMercadoPagoInput, type MercadoPagoLinkStatus } from '@tano/shared';
import { PaymentGatewayError } from '../../application/payment-gateway.js';
import { env } from '../../config/env.js';
import { encryptSecret } from '../../infrastructure/crypto/secret-box.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { getCredentialsKey } from '../../infrastructure/mercadopago/credentials.js';
import { getPaymentGateway } from '../../infrastructure/payment-gateway-registry.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const paymentSettingsRouter: ExpressRouter = Router();

const linkSelect = {
  slug: true,
  mpAccessTokenEnc: true,
  mpTokenLast4: true,
  mpUserId: true,
  mpStoreId: true,
  mpWebhookSecretEnc: true,
  mpLinkedAt: true,
} as const;

async function linkStatus(req: Request): Promise<MercadoPagoLinkStatus> {
  const tenant = await prisma.tenant.findUnique({ where: { id: req.tenantId }, select: linkSelect });
  if (!tenant) throw new AppError(401, 'Authentication required', 'SESSION_REQUIRED');
  const base = (env.PUBLIC_API_URL ?? `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  return {
    linked: tenant.mpAccessTokenEnc !== null,
    tokenLast4: tenant.mpTokenLast4,
    userId: tenant.mpUserId,
    linkedAt: tenant.mpLinkedAt?.toISOString() ?? null,
    webhookSecretSet: tenant.mpWebhookSecretEnc !== null,
    webhookUrl: `${base}/api/webhooks/mercadopago?tenant=${encodeURIComponent(tenant.slug)}`,
  };
}

/**
 * @openapi
 * /api/payment-settings/status:
 *   get:
 *     tags: [PaymentSettings]
 *     summary: Whether the POS can offer "QR Mercado Pago" (any operator)
 *     responses:
 *       200:
 *         description: "{ data: { mercadoPagoEnabled } }"
 */
paymentSettingsRouter.get('/status', async (req, res) => {
  const tenant = await prisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { mpAccessTokenEnc: true },
  });
  res.json({ data: { mercadoPagoEnabled: tenant?.mpAccessTokenEnc != null } });
});

/**
 * @openapi
 * /api/payment-settings/mercadopago:
 *   get:
 *     tags: [PaymentSettings]
 *     summary: Mercado Pago link status (never the token or the webhook secret)
 *     responses:
 *       200:
 *         description: Link status
 *       403:
 *         description: Missing settings.business permission
 */
paymentSettingsRouter.get('/mercadopago', requirePermission('settings.business'), async (req, res) => {
  res.json({ data: await linkStatus(req) });
});

/**
 * @openapi
 * /api/payment-settings/mercadopago:
 *   put:
 *     tags: [PaymentSettings]
 *     summary: Links (or re-links) Mercado Pago with a pasted access token
 *     responses:
 *       200:
 *         description: Linked
 *       400:
 *         description: Invalid body or MP_INVALID_TOKEN
 *       503:
 *         description: MP_NOT_CONFIGURED (server has no MP_CREDENTIALS_KEY)
 */
paymentSettingsRouter.put(
  '/mercadopago',
  requirePermission('settings.business'),
  validateRequest(linkMercadoPagoSchema),
  async (req, res) => {
    const input = req.body as LinkMercadoPagoInput;
    const key = getCredentialsKey();
    const gateway = getPaymentGateway();
    const token = input.accessToken;

    let userId: string;
    try {
      userId = (await gateway.getAccount(token)).userId;
    } catch (err) {
      throw toLinkError(err, 'MP_INVALID_TOKEN');
    }

    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { id: req.tenantId },
      select: { businessName: true, mpUserId: true, mpStoreId: true, mpWebhookSecretEnc: true },
    });
    const sameAccount = tenant.mpUserId === userId;

    let storeId: string;
    try {
      if (sameAccount && tenant.mpStoreId) {
        storeId = tenant.mpStoreId;
      } else {
        const externalId = `tano-${req.tenantId}`;
        const existing = await gateway.findStoreByExternalId(token, userId, externalId);
        storeId =
          existing?.id ??
          (
            await gateway.createStore(token, userId, {
              name: tenant.businessName,
              externalId,
              location: {
                cityName: input.store.city,
                stateName: input.store.state,
                latitude: input.store.latitude,
                longitude: input.store.longitude,
              },
            })
          ).id;
      }
    } catch (err) {
      throw toLinkError(err, 'MP_INVALID_TOKEN');
    }

    // Omitted secret keeps the stored one only for the same account; null or empty clears it.
    const secret = input.webhookSecret;
    let webhookSecretEnc: string | null;
    if (secret === undefined) webhookSecretEnc = sameAccount ? tenant.mpWebhookSecretEnc : null;
    else webhookSecretEnc = secret ? encryptSecret(secret, key) : null;

    await prisma.$transaction(async (tx) => {
      await tx.tenant.update({
        where: { id: req.tenantId },
        data: {
          mpAccessTokenEnc: encryptSecret(token, key),
          mpTokenLast4: token.slice(-4),
          mpUserId: userId,
          mpStoreId: storeId,
          mpWebhookSecretEnc: webhookSecretEnc,
          mpLinkedAt: new Date(),
        },
      });
      if (!sameAccount) {
        // POS ids belong to the previous Mercado Pago account.
        await tx.cashRegister.updateMany({ where: { tenantId: req.tenantId }, data: { mpExternalPosId: null } });
      }
    });

    res.json({ data: await linkStatus(req) });
  },
);

/**
 * @openapi
 * /api/payment-settings/mercadopago:
 *   delete:
 *     tags: [PaymentSettings]
 *     summary: Unlinks Mercado Pago and clears the stored credentials
 *     responses:
 *       200:
 *         description: Unlinked
 */
paymentSettingsRouter.delete('/mercadopago', requirePermission('settings.business'), async (req, res) => {
  await prisma.$transaction([
    prisma.tenant.update({
      where: { id: req.tenantId },
      data: {
        mpAccessTokenEnc: null,
        mpTokenLast4: null,
        mpUserId: null,
        mpStoreId: null,
        mpWebhookSecretEnc: null,
        mpLinkedAt: null,
      },
    }),
    prisma.cashRegister.updateMany({ where: { tenantId: req.tenantId }, data: { mpExternalPosId: null } }),
  ]);
  res.json({ data: await linkStatus(req) });
});

function toLinkError(err: unknown, invalidTokenCode: string): unknown {
  if (!(err instanceof PaymentGatewayError)) return err;
  if (err.code === 'INVALID_TOKEN') return new AppError(400, 'Mercado Pago rejected the access token', invalidTokenCode);
  if (err.code === 'UNAVAILABLE') return new AppError(502, 'Mercado Pago is not available, try again', 'MP_UNAVAILABLE');
  return new AppError(400, `Mercado Pago rejected the request: ${err.message}`, 'MP_REJECTED');
}
