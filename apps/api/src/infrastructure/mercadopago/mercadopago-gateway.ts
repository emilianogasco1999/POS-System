import {
  PaymentGatewayError,
  type CreatePosInput,
  type CreateQrOrderInput,
  type CreateStoreInput,
  type GatewayAccount,
  type GatewayOrder,
  type GatewayOrderStatus,
  type GatewayPos,
  type GatewayQrOrder,
  type GatewayStore,
  type PaymentGateway,
} from '../../application/payment-gateway.js';

const TIMEOUT_MS = 10_000;
const KNOWN_STATUSES: readonly GatewayOrderStatus[] = [
  'created',
  'processed',
  'canceled',
  'expired',
  'failed',
  'refunded',
  'action_required',
];

type Json = Record<string, any>;

function mapStatus(raw: unknown): GatewayOrderStatus {
  return KNOWN_STATUSES.includes(raw as GatewayOrderStatus) ? (raw as GatewayOrderStatus) : 'unknown';
}

function toOrder(body: Json): GatewayOrder {
  const payment = body.transactions?.payments?.[0];
  return {
    id: String(body.id),
    status: mapStatus(body.status),
    externalReference: body.external_reference ?? null,
    totalAmount: Number(body.total_amount ?? 0),
    ...(payment?.id ? { paymentId: String(payment.id) } : {}),
  };
}

/** HTTP adapter for Mercado Pago. Messages never include the access token. */
export function createMercadoPagoGateway(baseUrl: string): PaymentGateway {
  const root = baseUrl.replace(/\/+$/, '');

  async function call(
    token: string,
    method: 'GET' | 'POST',
    path: string,
    opts: { body?: unknown; idempotencyKey?: string } = {},
  ): Promise<Json> {
    let res: Response;
    try {
      res = await fetch(`${root}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(opts.idempotencyKey ? { 'X-Idempotency-Key': opts.idempotencyKey } : {}),
        },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PaymentGatewayError('UNAVAILABLE', 0, 'Mercado Pago did not respond');
    }
    const text = await res.text();
    let json: Json = {};
    try {
      json = text ? (JSON.parse(text) as Json) : {};
    } catch {
      json = {};
    }
    if (res.ok) return json;
    const detail = String(json.message ?? json.errors?.[0]?.message ?? json.error ?? `HTTP ${res.status}`);
    if (res.status === 401 || res.status === 403) throw new PaymentGatewayError('INVALID_TOKEN', res.status, detail);
    if (res.status === 404) throw new PaymentGatewayError('NOT_FOUND', res.status, detail);
    if (res.status === 429 || res.status >= 500) throw new PaymentGatewayError('UNAVAILABLE', res.status, detail);
    throw new PaymentGatewayError('REJECTED', res.status, detail);
  }

  return {
    async getAccount(token): Promise<GatewayAccount> {
      const body = await call(token, 'GET', '/users/me');
      return { userId: String(body.id) };
    },

    async findStoreByExternalId(token, userId, externalId): Promise<GatewayStore | null> {
      const body = await call(token, 'GET', `/users/${userId}/stores/search?external_id=${encodeURIComponent(externalId)}`);
      const found = (body.results as Json[] | undefined)?.find((s) => s.external_id === externalId);
      return found ? { id: String(found.id), externalId } : null;
    },

    async createStore(token, userId, input: CreateStoreInput): Promise<GatewayStore> {
      const body = await call(token, 'POST', `/users/${userId}/stores`, {
        body: {
          name: input.name,
          external_id: input.externalId,
          location: {
            street_name: 'Sin calle',
            street_number: 'S/N',
            city_name: input.location.cityName,
            state_name: input.location.stateName,
            latitude: input.location.latitude,
            longitude: input.location.longitude,
            reference: input.name,
          },
        },
      });
      return { id: String(body.id), externalId: input.externalId };
    },

    async createPos(token, input: CreatePosInput): Promise<GatewayPos> {
      const body = await call(token, 'POST', '/pos', {
        body: {
          name: input.name,
          fixed_amount: true,
          store_id: Number(input.storeId),
          external_id: input.externalId,
        },
      });
      return { id: String(body.id), externalId: input.externalId };
    },

    async createQrOrder(token, input: CreateQrOrderInput): Promise<GatewayQrOrder> {
      const amount = input.totalAmount.toFixed(2);
      const body = await call(token, 'POST', '/v1/orders', {
        idempotencyKey: input.idempotencyKey,
        body: {
          type: 'qr',
          total_amount: amount,
          description: input.description,
          external_reference: input.externalReference,
          expiration_time: input.expiresIn,
          config: { qr: { external_pos_id: input.externalPosId, mode: 'dynamic' } },
          transactions: { payments: [{ amount }] },
        },
      });
      return { id: String(body.id), status: mapStatus(body.status), qrData: String(body.type_response?.qr_data ?? '') };
    },

    async getOrder(token, id): Promise<GatewayOrder> {
      return toOrder(await call(token, 'GET', `/v1/orders/${encodeURIComponent(id)}`));
    },

    async cancelOrder(token, id, idempotencyKey): Promise<GatewayOrder> {
      return toOrder(
        await call(token, 'POST', `/v1/orders/${encodeURIComponent(id)}/cancel`, { idempotencyKey }),
      );
    },
  };
}
