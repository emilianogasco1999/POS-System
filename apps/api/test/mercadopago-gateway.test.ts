import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaymentGatewayError } from '../src/application/payment-gateway.js';
import { createMercadoPagoGateway } from '../src/infrastructure/mercadopago/mercadopago-gateway.js';

const gateway = createMercadoPagoGateway('https://mp.test');

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response> | Response) {
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => impl(String(url), init ?? {}));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Mercado Pago adapter (stubbed fetch)', () => {
  it('createQrOrder sends the dynamic QR order with idempotency key and bearer token', async () => {
    const fetchMock = stubFetch(() => json({ id: 'ORD1', status: 'created', type_response: { qr_data: '0002qr' } }, 201));
    const res = await gateway.createQrOrder('TOKEN', {
      externalPosId: 'tano1r1',
      externalReference: 'order-1-2',
      totalAmount: 8500,
      description: 'Bar ticket #3',
      idempotencyKey: 'key-123',
      expiresIn: 'PT10M',
    });
    expect(res).toEqual({ id: 'ORD1', status: 'created', qrData: '0002qr' });
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('https://mp.test/v1/orders');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer TOKEN');
    expect(headers['X-Idempotency-Key']).toBe('key-123');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      type: 'qr',
      total_amount: '8500.00',
      external_reference: 'order-1-2',
      expiration_time: 'PT10M',
      config: { qr: { external_pos_id: 'tano1r1', mode: 'dynamic' } },
    });
  });

  it('getOrder maps status, amount, reference and payment id', async () => {
    stubFetch(() =>
      json({
        id: 'ORD1',
        status: 'processed',
        total_amount: '8500.00',
        external_reference: 'order-1-2',
        transactions: { payments: [{ id: 'PAY9' }] },
      }),
    );
    expect(await gateway.getOrder('T', 'ORD1')).toEqual({
      id: 'ORD1',
      status: 'processed',
      externalReference: 'order-1-2',
      totalAmount: 8500,
      paymentId: 'PAY9',
    });
  });

  it('maps a 401 to INVALID_TOKEN', async () => {
    stubFetch(() => json({ message: 'bad token' }, 401));
    await expect(gateway.getOrder('T', 'X')).rejects.toMatchObject({ code: 'INVALID_TOKEN', httpStatus: 401 });
  });

  it('maps 404, 409 and 5xx', async () => {
    stubFetch(() => json({}, 404));
    await expect(gateway.getOrder('T', 'X')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    stubFetch(() => json({ message: 'not cancellable' }, 409));
    await expect(gateway.cancelOrder('T', 'X', 'k')).rejects.toMatchObject({ code: 'REJECTED' });
    stubFetch(() => json({}, 503));
    await expect(gateway.getOrder('T', 'X')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });

  it('maps a network failure or timeout to UNAVAILABLE without leaking the token', async () => {
    stubFetch(() => {
      throw new TypeError('fetch failed');
    });
    const err = await gateway.getOrder('SECRET-TOKEN', 'X').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PaymentGatewayError);
    expect(err).toMatchObject({ code: 'UNAVAILABLE', httpStatus: 0 });
    expect(String((err as Error).message)).not.toContain('SECRET-TOKEN');
  });
});
