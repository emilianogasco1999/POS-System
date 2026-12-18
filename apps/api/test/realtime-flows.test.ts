import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { encryptSecret, parseCredentialsKey } from '../src/infrastructure/crypto/secret-box.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { setPaymentGatewayForTests } from '../src/infrastructure/payment-gateway-registry.js';
import { FakePaymentGateway } from './fakes/fake-payment-gateway.js';
import {
  createOperatorProfile,
  createTable,
  createTenant,
  loginOperator,
  makePremium,
  openShiftFor,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';
import { loginCookie, openStream as openStreamAt, startSseServer, type SseServer } from './sse-harness.js';

/** End-to-end hint flows: a real request on one side, what each operator's stream receives on the other. */
let sse: SseServer;
let a: TenantFixture;
let b: TenantFixture;
let waiter: { id: number };
let bar: { id: number };
let cashier: { id: number };
const aborts: AbortController[] = [];

beforeAll(async () => {
  sse = await startSseServer();
});

afterAll(async () => {
  sse.close();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  await makePremium(a.tenantId);
  await makePremium(b.tenantId);
  waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Nico');
  bar = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Juli');
  cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Sofi');
});

afterEach(() => {
  for (const c of aborts.splice(0)) c.abort();
  setPaymentGatewayForTests(null);
});

async function stream(fixture: TenantFixture, profileId = fixture.profileId) {
  const s = await openStreamAt(sse.base, await loginCookie(sse.base, fixture, profileId), aborts);
  await s.read((t) => t.includes(': connected'));
  return s;
}

async function api(cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${sse.base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

describe('S7a/S7b/S7d sending and kitchen flow', () => {
  it('sending refreshes the bar; marking ready tells the waiter, the tables and the bar', async () => {
    const table = await createTable(a.tenantId, 'Mesa 1');
    const waiterCookie = await loginCookie(sse.base, a, waiter.id);
    const barCookie = await loginCookie(sse.base, a, bar.id);
    const barra = await stream(a, bar.id);
    const mozo = await stream(a, waiter.id);

    const opened = await api(waiterCookie, 'POST', `/api/tables/${table.id}/open`, {
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(opened.status).toBe(201);
    const orderId = opened.body.data.id as number;
    // Opening only drafts: nothing reaches the kitchen yet.
    await barra.expectNo('kds-changed');

    expect((await api(waiterCookie, 'POST', `/api/tables/orders/${orderId}/send`)).status).toBe(200);
    await barra.read((t) => t.includes('event: kds-changed'));
    await mozo.read((t) => t.includes('event: tables-changed'));

    const board = await api(barCookie, 'GET', '/api/kds?station=bar');
    const itemId = board.body.data.tickets[0].items[0].id as number;
    expect((await api(barCookie, 'POST', `/api/kds/items/${itemId}/ready`)).status).toBe(204);

    const text = await mozo.read((t) => t.includes('event: items-ready'));
    expect(text).toContain('event: items-ready');
    await barra.read((t) => t.split('event: kds-changed').length > 2); // the ready itself refreshes other screens
  });
});

describe('hints are only published for writes that succeed, and stay inside the business', () => {
  it('a rejected write (403) tells nobody', async () => {
    const mozo = await stream(a, waiter.id);
    const barCookie = await loginCookie(sse.base, a, bar.id);
    expect((await api(barCookie, 'POST', '/api/tables/config', { name: 'Mesa X' })).status).toBe(403);
    await mozo.expectNo('tables-changed');
  });

  it("another business's writes never reach this business", async () => {
    const mozo = await stream(a, waiter.id);
    const otherAdmin = await loginCookie(sse.base, b);
    expect((await api(otherAdmin, 'POST', '/api/tables/config', { name: 'Mesa B' })).status).toBe(201);
    await mozo.expectNo('tables-changed');
  });
});

describe('S7c payment-confirmed through the real Mercado Pago webhook', () => {
  it('a processed order pushes the confirmation to cashiers and waiters, not the bar', async () => {
    const key = parseCredentialsKey(env.MP_CREDENTIALS_KEY!);
    await prisma.tenant.update({
      where: { id: a.tenantId },
      data: {
        mpAccessTokenEnc: encryptSecret('APP_USR-valid-token-0001-1234', key),
        mpTokenLast4: '1234',
        mpUserId: '98765',
        mpStoreId: 'store-1',
        mpWebhookSecretEnc: null,
        mpLinkedAt: new Date(),
      },
    });
    const gateway = new FakePaymentGateway();
    setPaymentGatewayForTests(gateway);
    const shiftId = await openShiftFor(a);

    const agent = await loginOperator(createApp(), a);
    const sale = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'mp_qr',
      items: [{ productId: a.productId, quantity: 2 }],
    });
    const qr = await agent.post(`/api/orders/${sale.body.data.id}/mp-qr`).send();
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: qr.body.data.id } });

    const caja = await stream(a, cashier.id);
    const mozo = await stream(a, waiter.id);
    const barra = await stream(a, bar.id);

    gateway.setOrderStatus(payment.mpOrderId!, 'processed', 'PAY-1');
    const hook = await request(createApp())
      .post(`/api/webhooks/mercadopago?tenant=bar-a&data.id=${payment.mpOrderId}`)
      .send({ action: 'order.processed', type: 'order', data: { id: payment.mpOrderId } });
    expect(hook.status).toBe(200);

    const text = await caja.read((t) => t.includes('event: payment-confirmed'));
    expect(text).toContain(`"orderId":${sale.body.data.id}`);
    await mozo.read((t) => t.includes('event: payment-confirmed'));
    await barra.expectNo('payment-confirmed');

    // A repeated webhook must not announce the same payment twice.
    await request(createApp())
      .post(`/api/webhooks/mercadopago?tenant=bar-a&data.id=${payment.mpOrderId}`)
      .send({ action: 'order.processed', type: 'order', data: { id: payment.mpOrderId } });
    await new Promise((r) => setTimeout(r, 400));
    const all = await caja.read(() => true);
    expect(all.split('event: payment-confirmed').length - 1).toBe(1);
  });
});

describe('stream cap per session', () => {
  it('a session keeps at most 5 streams: opening a sixth ends the oldest', async () => {
    const cookie = await loginCookie(sse.base, a);
    const streams = [];
    for (let i = 0; i < 6; i++) {
      const s = await openStreamAt(sse.base, cookie, aborts);
      await s.read((t) => t.includes(': connected'));
      streams.push(s);
    }
    expect(await streams[0]!.closedWithin(1500)).toBe('closed');
    expect(await streams[5]!.closedWithin(300)).toBe('still open');
  });
});
