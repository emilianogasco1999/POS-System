/**
 * Port to the payment provider (Mercado Pago today). Every call receives the decrypted access
 * token of the business; amounts are plain numbers in pesos (the adapter formats them).
 * Routes obtain an implementation through `getPaymentGateway()`; tests swap in a fake.
 */

export type PaymentGatewayErrorCode =
  /** 401/403: the token is invalid, expired or lacks permissions. */
  | 'INVALID_TOKEN'
  | 'NOT_FOUND'
  /** The provider refused the request (400/409/422): bad data or wrong state (e.g. cancelling a paid order). */
  | 'REJECTED'
  /** Timeout, network failure, 429 or 5xx: safe to retry later. */
  | 'UNAVAILABLE';

export class PaymentGatewayError extends Error {
  constructor(
    public readonly code: PaymentGatewayErrorCode,
    /** HTTP status returned by the provider; 0 when there was no response (timeout, network). */
    public readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}

/** Provider order status. Note the provider spells it `canceled` (one l). `unknown` = unmapped value. */
export type GatewayOrderStatus =
  | 'created'
  | 'processed'
  | 'canceled'
  | 'expired'
  | 'failed'
  | 'refunded'
  | 'action_required'
  | 'unknown';

export interface GatewayAccount {
  userId: string;
}

export interface GatewayStoreLocation {
  cityName: string;
  stateName: string;
  latitude: number;
  longitude: number;
}

export interface CreateStoreInput {
  name: string;
  externalId: string;
  location: GatewayStoreLocation;
}

export interface GatewayStore {
  id: string;
  externalId: string;
}

export interface CreatePosInput {
  storeId: string;
  /** Up to 40 alphanumeric characters. */
  externalId: string;
  name: string;
}

export interface GatewayPos {
  id: string;
  externalId: string;
}

export interface CreateQrOrderInput {
  /** The POS `externalId` created with createPos. */
  externalPosId: string;
  /** Our own reference (e.g. the payment attempt id); echoed back in getOrder and webhooks. */
  externalReference: string;
  /** Amount in pesos, e.g. 8500 (sent as "8500.00"). */
  totalAmount: number;
  description: string;
  /** Same key on a retry returns the same order instead of creating another. */
  idempotencyKey: string;
  /** ISO 8601 duration, e.g. "PT10M". */
  expiresIn: string;
}

export interface GatewayQrOrder {
  id: string;
  status: GatewayOrderStatus;
  /** EMVCo text the web draws as a QR. */
  qrData: string;
}

export interface GatewayOrder {
  id: string;
  status: GatewayOrderStatus;
  externalReference: string | null;
  totalAmount: number;
  /** Id of the payment inside the order, once there is one. */
  paymentId?: string;
}

export interface PaymentGateway {
  /** GET /users/me. Throws PaymentGatewayError INVALID_TOKEN for a bad token. */
  getAccount(token: string): Promise<GatewayAccount>;
  /** Looks up a store by our external id; null when it does not exist. */
  findStoreByExternalId(token: string, userId: string, externalId: string): Promise<GatewayStore | null>;
  createStore(token: string, userId: string, input: CreateStoreInput): Promise<GatewayStore>;
  /** Creates a fixed-amount POS (required for dynamic QR). */
  createPos(token: string, input: CreatePosInput): Promise<GatewayPos>;
  createQrOrder(token: string, input: CreateQrOrderInput): Promise<GatewayQrOrder>;
  getOrder(token: string, id: string): Promise<GatewayOrder>;
  /** Only works while the order is `created`; otherwise throws REJECTED. */
  cancelOrder(token: string, id: string, idempotencyKey: string): Promise<GatewayOrder>;
}
