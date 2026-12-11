import { env } from '../../config/env.js';
import { AppError } from '../../presentation/middlewares/error-handler.js';
import { decryptSecret, parseCredentialsKey } from '../crypto/secret-box.js';
import { prisma } from '../database/prisma.client.js';

/** The AES key, or a 503 MP_NOT_CONFIGURED when the server has no (valid) MP_CREDENTIALS_KEY. */
export function getCredentialsKey(raw: string | undefined = env.MP_CREDENTIALS_KEY): Buffer {
  try {
    if (raw) return parseCredentialsKey(raw);
  } catch {
    // falls through to the typed error below
  }
  throw new AppError(503, 'Mercado Pago is not configured on this server', 'MP_NOT_CONFIGURED');
}

export interface TenantMercadoPagoCredentials {
  accessToken: string;
  userId: string;
  storeId: string | null;
  /** null when the business did not paste a webhook secret. */
  webhookSecret: string | null;
}

/** Decrypted credentials of a linked tenant, or null when it is not linked. */
export async function loadTenantMercadoPagoCredentials(
  tenantId: number,
): Promise<TenantMercadoPagoCredentials | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { mpAccessTokenEnc: true, mpUserId: true, mpStoreId: true, mpWebhookSecretEnc: true },
  });
  if (!tenant?.mpAccessTokenEnc || !tenant.mpUserId) return null;
  const key = getCredentialsKey();
  return {
    accessToken: decryptSecret(tenant.mpAccessTokenEnc, key),
    userId: tenant.mpUserId,
    storeId: tenant.mpStoreId,
    webhookSecret: tenant.mpWebhookSecretEnc ? decryptSecret(tenant.mpWebhookSecretEnc, key) : null,
  };
}
