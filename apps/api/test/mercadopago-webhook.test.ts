import { nextShiftNumber } from '../src/application/cash-shift-number.js';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { PaymentGatewayError } from '../src/application/payment-gateway.js';
import { encryptSecret, parseCredentialsKey } from '../src/infrastructure/crypto/secret-box.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { setPaymentGatewayForTests } from '../src/infrastructure/payment-gateway-registry.js';
import { FakePaymentGateway } from './fakes/fake-payment-gateway.js';
import { businessDayOf } from '../src/domain/business-day.js';
import { createTenant, loginOperator, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
const TOKEN = 'APP_USR-valid-token-0001-1234';
const SECRET = 'whsec-test';
let a: TenantFixture;
let gateway: FakePaymentGateway;
let shiftId: number;

async function link(tenant: TenantFixture, webhookSecret: string | null) {
  const key = parseCredentialsKey(env.MP_CREDENTIALS_KEY!);
  await prisma.tenant.update({
    where: { id: tenant.tenantId },
    data: {
      mpAccessTokenEnc: encryptSecret(TOKEN, key),
      mpTokenLast4: '1234',
      mpUserId: '98765',
      mpStoreId: 'store-1',
      mpWebhookSecretEnc: webhookSecret ? encryptSecret(webhookSecret, key) : null,
      mpLinkedAt: new Date(),
    },
  });
}

/** Creates an open mp_qr sale with a pending QR attempt; returns ids. */
async function pendingSale() {
  const agent = await loginOperator(app, a);
  const sale = await agent.post('/api/orders').send({
    cashRegisterId: a.cashRegisterId,
    cashShiftId: shiftId,
    paymentMethod: 'mp_qr',
    items: [{ productId: a.productId, quantity: 2 }],
  });
  const qr = await agent.post(`/api/orders/${sale.body.data.id}/mp-qr`).send();
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: qr.body.data.id } });
  return { agent, orderId: sale.body.data.id as number, paymentId: payment.id, mpOrderId: payment.mpOrderId! };
}

function sign(dataId: string, requestId: string, ts: string, secret = SECRET) {
  return createHmac('sha256', secret).update(`id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`).digest('hex');
}

function post(slug: string, mpOrderId: string, headers: Record<string, string> = {}) {
  return request(app)
    .post(`/api/webhooks/mercadopago?tenant=${slug}&data.id=${mpOrderId}`)
    .set(headers)
    .send({ action: 'order.processed', type: 'order', data: { id: mpOrderId } });
}

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  gateway = new FakePaymentGateway();
  setPaymentGatewayForTests(gateway);
  const shift = await prisma.cashShift.create({
    data: {
      tenantId: a.tenantId, shiftNumber: await nextShiftNumber(prisma, a.tenantId),
      cashRegisterId: a.cashRegisterId,
      openedById: a.profileId,
      openingCash: 1000,
      status: 'open',
    },
  });
  shiftId = shift.id;
});

afterEach(() => setPaymentGatewayForTests(null));
afterAll(async () => {
  await prisma.$disconnect();
});

describe('Mercado Pago webhook', () => {
  it('valid signature -> 200 and the order is paid with mp_qr', async () => {
    await link(a, SECRET);
    const { orderId, mpOrderId } = await pendingSale();
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    const res = await post('bar-a', mpOrderId, {
      'x-request-id': 'req-1',
      'x-signature': `ts=1700000000,v1=${sign(mpOrderId, 'req-1', '1700000000')}`,
    });
    expect(res.status).toBe(200);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order).toMatchObject({ status: 'paid', paymentMethod: 'mp_qr' });
  });

  it('invalid or missing signature -> 401 and nothing changes', async () => {
    await link(a, SECRET);
    const { orderId, mpOrderId } = await pendingSale();
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    const bad = await post('bar-a', mpOrderId, {
      'x-request-id': 'req-1',
      'x-signature': `ts=1700000000,v1=${sign(mpOrderId, 'req-1', '1700000000', 'wrong')}`,
    });
    expect(bad.status).toBe(401);
    expect((await post('bar-a', mpOrderId)).status).toBe(401);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('open');
  });

  it('no secret configured -> processed anyway through getOrder', async () => {
    await link(a, null);
    const { orderId, mpOrderId } = await pendingSale();
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    expect((await post('bar-a', mpOrderId)).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('paid');
  });

  it('never trusts the payload: a body saying processed does nothing while the gateway says created', async () => {
    await link(a, null);
    const { orderId, mpOrderId } = await pendingSale();
    expect((await post('bar-a', mpOrderId)).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('open');
  });

  it('unknown tenant -> 404; unknown order -> 200', async () => {
    await link(a, null);
    expect((await post('nope', 'ORD1')).status).toBe(404);
    expect((await post('bar-a', 'ORD-unknown')).status).toBe(200);
  });

  it('the same notification twice (and concurrently with a poll) pays the order once', async () => {
    await link(a, null);
    const { agent, orderId, paymentId, mpOrderId } = await pendingSale();
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    const results = await Promise.all([
      post('bar-a', mpOrderId),
      post('bar-a', mpOrderId),
      agent.get(`/api/payments/${paymentId}`),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await prisma.order.count({ where: { id: orderId, status: 'paid' } })).toBe(1);
    expect((await post('bar-a', mpOrderId)).status).toBe(200);
    const today = businessDayOf(new Date());
    const report = await agent.get(`/api/reports/daily?date=${today}&tzOffsetMinutes=0`);
    expect(report.body.data.ordersCount).toBe(1);
    expect(report.body.data.byPaymentMethod.mp_qr).toBe(2000);
  });

  it('gateway UNAVAILABLE -> 503 so Mercado Pago retries', async () => {
    await link(a, null);
    const { mpOrderId } = await pendingSale();
    gateway.failNext.getOrder = new PaymentGatewayError('UNAVAILABLE', 503, 'down');
    expect((await post('bar-a', mpOrderId)).status).toBe(503);
  });
});
