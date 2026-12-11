import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { PaymentGatewayError } from '../src/application/payment-gateway.js';
import { encryptSecret, parseCredentialsKey } from '../src/infrastructure/crypto/secret-box.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { setPaymentGatewayForTests } from '../src/infrastructure/payment-gateway-registry.js';
import { FakePaymentGateway } from './fakes/fake-payment-gateway.js';
import { createTenant, loginOperator, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
const TOKEN = 'APP_USR-valid-token-0001-1234';
let a: TenantFixture;
let b: TenantFixture;
let gateway: FakePaymentGateway;
let shiftId: number;

async function linkTenant(tenant: TenantFixture, webhookSecret: string | null = null) {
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

async function openShift(tenant: TenantFixture) {
  const shift = await prisma.cashShift.create({
    data: {
      tenantId: tenant.tenantId,
      cashRegisterId: tenant.cashRegisterId,
      openedById: tenant.profileId,
      openingCash: 1000,
      status: 'open',
    },
  });
  return shift.id;
}

type Agent = Awaited<ReturnType<typeof loginOperator>>;

/** Creates a mp_qr sale of `quantity` x product (price 1000) and returns the order body. */
async function createMpSale(agent: Agent, tenant: TenantFixture, shift: number, quantity = 1) {
  const res = await agent.post('/api/orders').send({
    cashRegisterId: tenant.cashRegisterId,
    cashShiftId: shift,
    paymentMethod: 'mp_qr',
    items: [{ productId: tenant.productId, quantity }],
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: number; status: string; totalAmount: string };
}

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  await linkTenant(a);
  gateway = new FakePaymentGateway();
  setPaymentGatewayForTests(gateway);
  shiftId = await openShift(a);
});

afterEach(() => {
  setPaymentGatewayForTests(null);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('S2.1 QR by exact amount', () => {
  it('a mp_qr sale is created open; /mp-qr returns the QR for the exact total and reuses the POS', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId, 1);
    expect(order.status).toBe('open');

    const res = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ orderId: order.id, status: 'pending', amount: 1000 });
    expect(res.body.data.qrData).toMatch(/^00020101fake-qr-/);
    expect(res.body.data.expiresAt).toBeTruthy();

    const qrCalls = gateway.callsOf('createQrOrder');
    expect(qrCalls).toHaveLength(1);
    expect(qrCalls[0]!.args[0]).toMatchObject({ totalAmount: 1000, expiresIn: 'PT10M' });
    expect((qrCalls[0]!.args[0] as { externalReference: string }).externalReference).toMatch(
      new RegExp(`^order-${order.id}-`),
    );
    expect(gateway.callsOf('createPos')).toHaveLength(1);
    const register = await prisma.cashRegister.findUniqueOrThrow({ where: { id: a.cashRegisterId } });
    expect(register.mpExternalPosId).toBe(`tano${a.tenantId}r${a.cashRegisterId}`);
  });

  it('charges the exact total of a multi-item sale (8500)', async () => {
    await prisma.product.update({ where: { id: a.productId }, data: { price: 8500 } });
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const res = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    expect(res.body.data.amount).toBe(8500);
    expect((gateway.callsOf('createQrOrder')[0]!.args[0] as { totalAmount: number }).totalAmount).toBe(8500);
  });

  it('a second sale reuses the register POS and a repeated request reuses the pending attempt', async () => {
    const agent = await loginOperator(app, a);
    const o1 = await createMpSale(agent, a, shiftId);
    const first = await agent.post(`/api/orders/${o1.id}/mp-qr`).send();
    const again = await agent.post(`/api/orders/${o1.id}/mp-qr`).send();
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(gateway.callsOf('createQrOrder')).toHaveLength(1);

    const o2 = await createMpSale(agent, a, shiftId);
    await agent.post(`/api/orders/${o2.id}/mp-qr`).send().expect(201);
    expect(gateway.callsOf('createPos')).toHaveLength(1);
    expect(gateway.callsOf('createQrOrder')).toHaveLength(2);
  });

  it('other methods are still paid immediately', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(res.body.data.status).toBe('paid');
  });

  it('not linked -> 409 MP_NOT_LINKED', async () => {
    const agent = await loginOperator(app, b);
    const shiftB = await openShift(b);
    const order = await createMpSale(agent, b, shiftB);
    const res = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('MP_NOT_LINKED');
  });

  it("another tenant's order -> 404; paid order and closed shift -> 409", async () => {
    const agentA = await loginOperator(app, a);
    const agentB = await loginOperator(app, b);
    const order = await createMpSale(agentA, a, shiftId);
    await agentB.post(`/api/orders/${order.id}/mp-qr`).send().expect(404);

    await prisma.cashShift.update({ where: { id: shiftId }, data: { status: 'closed', closedAt: new Date() } });
    await agentA.post(`/api/orders/${order.id}/mp-qr`).send().expect(409);

    const open2 = await openShift(a);
    const paid = await agentA.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: open2,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    await agentA.post(`/api/orders/${paid.body.data.id}/mp-qr`).send().expect(409);
  });

  it('closing the shift with an open mp_qr sale -> 409 OPEN_ORDERS', async () => {
    const agent = await loginOperator(app, a);
    await createMpSale(agent, a, shiftId);
    const res = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 1000 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('OPEN_ORDERS');
  });
});

describe('S2.2 automatic confirmation by polling', () => {
  it('approved at the gateway -> payment approved, order paid with mp_qr and counted in the report', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId, 2);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    const pending = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(pending.body.data).toMatchObject({ status: 'pending', amount: 2000 });

    const mpOrderId = [...gateway.orders.keys()][0]!;
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    const res = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('approved');
    expect(res.body.data.approvedAt).toBeTruthy();

    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('paid');
    expect(row.paymentMethod).toBe('mp_qr');

    const today = new Date().toISOString().slice(0, 10);
    const report = await agent.get(`/api/reports/daily?date=${today}&tzOffsetMinutes=0`);
    expect(report.body.data.byPaymentMethod.mp_qr).toBe(2000);
    expect(report.body.data.ordersCount).toBe(1);
  });

  it('an amount mismatch is not approved', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    const mpOrderId = [...gateway.orders.keys()][0]!;
    gateway.orders.get(mpOrderId)!.totalAmount = 1;
    gateway.setOrderStatus(mpOrderId, 'processed', 'PAY-1');
    const res = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(res.body.data.status).toBe('pending');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');
  });

  it('expired / failed at the gateway are reflected; UNAVAILABLE keeps pending with 200', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    gateway.failNext.getOrder = new PaymentGatewayError('UNAVAILABLE', 503, 'down');
    const down = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(down.status).toBe(200);
    expect(down.body.data.status).toBe('pending');

    gateway.setOrderStatus([...gateway.orders.keys()][0]!, 'expired');
    const res = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(res.body.data.status).toBe('expired');
  });

  it("another tenant's payment -> 404", async () => {
    const agentA = await loginOperator(app, a);
    const agentB = await loginOperator(app, b);
    const order = await createMpSale(agentA, a, shiftId);
    const qr = await agentA.post(`/api/orders/${order.id}/mp-qr`).send();
    await agentB.get(`/api/payments/${qr.body.data.id}`).expect(404);
    await agentB.post(`/api/payments/${qr.body.data.id}/cancel`).send().expect(404);
  });

  it('if the shift is closed meanwhile the attempt is approved but the order stays open', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    await prisma.cashShift.update({ where: { id: shiftId }, data: { status: 'closed', closedAt: new Date() } });
    gateway.setOrderStatus([...gateway.orders.keys()][0]!, 'processed', 'PAY-1');
    const res = await agent.get(`/api/payments/${qr.body.data.id}`);
    expect(res.body.data.status).toBe('approved');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');
  });
});

describe('S2.3 cancel and charge with another method', () => {
  it('cancel -> cancelled, order open; then cash charge pays it; mp_qr charge -> 400', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    const cancel = await agent.post(`/api/payments/${qr.body.data.id}/cancel`).send();
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancelled');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');

    await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'mp_qr' }).expect(400);
    const low = await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash', cashReceived: 10 });
    expect(low.status).toBe(400);
    const paid = await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash', cashReceived: 1000 });
    expect(paid.status).toBe(200);
    expect(paid.body.data).toMatchObject({ status: 'paid', paymentMethod: 'cash' });
  });

  it('cancel when the buyer already paid -> 409 PAYMENT_ALREADY_APPROVED and the order is paid', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    gateway.setOrderStatus([...gateway.orders.keys()][0]!, 'processed', 'PAY-1');
    const res = await agent.post(`/api/payments/${qr.body.data.id}/cancel`).send();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PAYMENT_ALREADY_APPROVED');
    expect(res.body.data.status).toBe('approved');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('paid');
  });

  it('cancel when the gateway already expired the order -> expired attempt', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    gateway.setOrderStatus([...gateway.orders.keys()][0]!, 'expired');
    const res = await agent.post(`/api/payments/${qr.body.data.id}/cancel`).send();
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('expired');
  });

  it('charging another method cancels the pending attempt at the gateway first', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'card' }).expect(200);
    expect(gateway.callsOf('cancelOrder')).toHaveLength(1);
    const row = await prisma.payment.findUniqueOrThrow({ where: { id: qr.body.data.id } });
    expect(row.status).toBe('cancelled');
  });

  it('charges a POS open order of another tenant -> 404 and a paid order -> 409', async () => {
    const agentA = await loginOperator(app, a);
    const agentB = await loginOperator(app, b);
    const order = await createMpSale(agentA, a, shiftId);
    await agentB.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash' }).expect(404);
    await agentA.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash' }).expect(200);
    await agentA.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash' }).expect(409);
  });
});

describe('S2.4 idempotent approval', () => {
  it('poll and poll concurrently approve once', async () => {
    const agent = await loginOperator(app, a);
    const order = await createMpSale(agent, a, shiftId);
    const qr = await agent.post(`/api/orders/${order.id}/mp-qr`).send();
    gateway.setOrderStatus([...gateway.orders.keys()][0]!, 'processed', 'PAY-1');
    const results = await Promise.all([
      agent.get(`/api/payments/${qr.body.data.id}`),
      agent.get(`/api/payments/${qr.body.data.id}`),
      agent.get(`/api/payments/${qr.body.data.id}`),
    ]);
    for (const r of results) expect(r.body.data.status).toBe('approved');
    const orders = await prisma.order.findMany({ where: { tenantId: a.tenantId, status: 'paid' } });
    expect(orders).toHaveLength(1);
    const today = new Date().toISOString().slice(0, 10);
    const report = await agent.get(`/api/reports/daily?date=${today}&tzOffsetMinutes=0`);
    expect(report.body.data.byPaymentMethod.mp_qr).toBe(1000);
    expect(report.body.data.ordersCount).toBe(1);
  });
});
