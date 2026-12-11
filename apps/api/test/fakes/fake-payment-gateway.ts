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
} from '../../src/application/payment-gateway.js';

/** Configurable in-memory PaymentGateway: tests never touch the network. */
export class FakePaymentGateway implements PaymentGateway {
  /** Access token -> Mercado Pago user id. Any other token is rejected as invalid. */
  validTokens = new Map<string, string>([['APP_USR-valid-token-0001-1234', '98765']]);
  /** Stores already existing in the (fake) Mercado Pago account, by externalId. */
  stores = new Map<string, GatewayStore>();
  orders = new Map<string, GatewayOrder>();
  /** When set, the next call of that method rejects with this error. */
  failNext: Partial<Record<keyof PaymentGateway, PaymentGatewayError>> = {};
  calls: Array<{ method: keyof PaymentGateway; token: string; args: unknown[] }> = [];
  private seq = 0;

  private record(method: keyof PaymentGateway, token: string, ...args: unknown[]): void {
    this.calls.push({ method, token, args });
    const err = this.failNext[method];
    if (err) {
      delete this.failNext[method];
      throw err;
    }
  }

  private assertToken(token: string): string {
    const userId = this.validTokens.get(token);
    if (!userId) throw new PaymentGatewayError('INVALID_TOKEN', 401, 'Invalid access token');
    return userId;
  }

  callsOf(method: keyof PaymentGateway) {
    return this.calls.filter((c) => c.method === method);
  }

  async getAccount(token: string): Promise<GatewayAccount> {
    this.record('getAccount', token);
    return { userId: this.assertToken(token) };
  }

  async findStoreByExternalId(token: string, userId: string, externalId: string): Promise<GatewayStore | null> {
    this.record('findStoreByExternalId', token, userId, externalId);
    this.assertToken(token);
    return this.stores.get(externalId) ?? null;
  }

  async createStore(token: string, userId: string, input: CreateStoreInput): Promise<GatewayStore> {
    this.record('createStore', token, userId, input);
    this.assertToken(token);
    const store = { id: `store-${++this.seq}`, externalId: input.externalId };
    this.stores.set(input.externalId, store);
    return store;
  }

  async createPos(token: string, input: CreatePosInput): Promise<GatewayPos> {
    this.record('createPos', token, input);
    this.assertToken(token);
    return { id: `pos-${++this.seq}`, externalId: input.externalId };
  }

  async createQrOrder(token: string, input: CreateQrOrderInput): Promise<GatewayQrOrder> {
    this.record('createQrOrder', token, input);
    this.assertToken(token);
    const id = `ORD${++this.seq}`;
    this.orders.set(id, {
      id,
      status: 'created',
      externalReference: input.externalReference,
      totalAmount: input.totalAmount,
    });
    return { id, status: 'created', qrData: `00020101fake-qr-${id}` };
  }

  async getOrder(token: string, id: string): Promise<GatewayOrder> {
    this.record('getOrder', token, id);
    this.assertToken(token);
    const order = this.orders.get(id);
    if (!order) throw new PaymentGatewayError('NOT_FOUND', 404, 'Order not found');
    return { ...order };
  }

  async cancelOrder(token: string, id: string, idempotencyKey: string): Promise<GatewayOrder> {
    this.record('cancelOrder', token, id, idempotencyKey);
    this.assertToken(token);
    const order = this.orders.get(id);
    if (!order) throw new PaymentGatewayError('NOT_FOUND', 404, 'Order not found');
    if (order.status !== 'created') throw new PaymentGatewayError('REJECTED', 409, 'Order is not cancellable');
    order.status = 'canceled';
    return { ...order };
  }

  /** Test helper: simulate the buyer paying (or the order changing state) on Mercado Pago's side. */
  setOrderStatus(id: string, status: GatewayOrderStatus, paymentId?: string): void {
    const order = this.orders.get(id);
    if (!order) throw new Error(`unknown fake order ${id}`);
    order.status = status;
    if (paymentId) order.paymentId = paymentId;
  }
}
