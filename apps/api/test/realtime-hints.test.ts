import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifyItemsReady } from '../src/application/item-events.js';
import { approvePayment } from '../src/application/qr-payments.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createOperatorProfile, createTenant, makePremium, openShiftFor, resetDatabase, type TenantFixture } from './helpers.js';
import { loginCookie, openStream as openStreamAt, startSseServer, type SseServer } from './sse-harness.js';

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
  waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Nico');
  bar = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Juli');
  cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Sofi');
});

afterEach(() => {
  for (const c of aborts.splice(0)) c.abort();
});

/** A stream already confirmed as connected, for one operator of `fixture`. */
async function stream(fixture: TenantFixture, profileId = fixture.profileId) {
  const s = await openStreamAt(sse.base, await loginCookie(sse.base, fixture, profileId), aborts);
  await s.read((t) => t.includes(': connected'));
  return s;
}

const dataOf = (text: string, type: string) => {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l === `event: ${type}`);
  return JSON.parse(lines[at + 1]!.slice('data: '.length)) as Record<string, unknown>;
};

async function adminAgentCookie() {
  return loginCookie(sse.base, a);
}

async function api(cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${sse.base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

async function paidCashOrder(cookie: string, shiftId: number) {
  const res = await api(cookie, 'POST', '/api/orders', {
    cashRegisterId: a.cashRegisterId,
    cashShiftId: shiftId,
    paymentMethod: 'cash',
    items: [{ productId: a.productId, quantity: 1 }],
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: number; ticketNumber: number };
}

describe('S7b items-ready', () => {
  it('reaches waiters (tables.open) of the same business only', async () => {
    const mozo = await stream(a, waiter.id);
    const barra = await stream(a, bar.id);
    const otherTenantAdmin = await stream(b);
    notifyItemsReady({ tenantId: a.tenantId, itemIds: [1, 2] });
    const text = await mozo.read((t) => t.includes('event: items-ready'));
    expect(dataOf(text, 'items-ready')).toMatchObject({ count: 2 });
    await barra.expectNo('items-ready');
    await otherTenantAdmin.expectNo('items-ready');
  });
});

describe('S7d tables-changed', () => {
  it('tells waiters when someone changes the tables; the kitchen screen is not told', async () => {
    const mozo = await stream(a, waiter.id);
    const barra = await stream(a, bar.id);
    const res = await api(await adminAgentCookie(), 'POST', '/api/tables/config', { name: 'Mesa 99' });
    expect(res.status).toBe(201);
    await mozo.read((t) => t.includes('event: tables-changed'));
    await barra.expectNo('tables-changed');
  });
});

describe('S7a kds-changed and S7e order-voided', () => {
  it('a sale refreshes the KDS screens (bar), not the waiters', async () => {
    const barra = await stream(a, bar.id);
    const mozo = await stream(a, waiter.id);
    const cookie = await adminAgentCookie();
    const shiftId = await openShiftFor(a);
    await paidCashOrder(cookie, shiftId);
    await barra.read((t) => t.includes('event: kds-changed'));
    await mozo.expectNo('kds-changed');
  });

  it('voiding tells the KDS and the operators with orders.void, with the actor, but not waiters', async () => {
    const cookie = await adminAgentCookie();
    const shiftId = await openShiftFor(a);
    const order = await paidCashOrder(cookie, shiftId);
    const barra = await stream(a, bar.id);
    const caja = await stream(a, cashier.id);
    const mozo = await stream(a, waiter.id);

    const res = await api(cookie, 'POST', `/api/orders/${order.id}/void`, { reason: 'error de carga' });
    expect(res.status).toBe(200);

    const text = await caja.read((t) => t.includes('event: order-voided'));
    expect(dataOf(text, 'order-voided')).toMatchObject({
      orderId: order.id,
      ticketNumber: order.ticketNumber,
      actorId: a.profileId,
    });
    await barra.read((t) => t.includes('event: order-voided'));
    await mozo.expectNo('order-voided');
  });
});

describe('S7f shift-closed', () => {
  it('tells the operators who work shifts, without leaking the cash difference', async () => {
    const cookie = await adminAgentCookie();
    const shiftId = await openShiftFor(a);
    const caja = await stream(a, cashier.id);
    const barra = await stream(a, bar.id);

    const res = await api(cookie, 'POST', `/api/cash-shifts/${shiftId}/close`, { declaredCash: 0 });
    expect(res.status).toBe(200);

    const text = await caja.read((t) => t.includes('event: shift-closed'));
    const data = dataOf(text, 'shift-closed');
    expect(data).toMatchObject({ shiftId, shiftNumber: 1, actorId: a.profileId });
    expect(Object.keys(data).sort()).toEqual(['actorId', 'shiftId', 'shiftNumber']);
    await barra.expectNo('shift-closed');
  });
});

describe('S7c payment-confirmed', () => {
  it('reaches whoever can sell (cashier, waiter), not the bar', async () => {
    const shiftId = await openShiftFor(a);
    const order = await prisma.order.create({
      data: {
        tenantId: a.tenantId,
        ticketNumber: 9001,
        channel: 'pos',
        status: 'open',
        paymentMethod: 'mp_qr',
        totalAmount: 2000,
        cashRegisterId: a.cashRegisterId,
        cashShiftId: shiftId,
        createdById: a.profileId,
      },
    });
    const payment = await prisma.payment.create({
      data: {
        tenantId: a.tenantId,
        orderId: order.id,
        method: 'mp_qr',
        status: 'pending',
        amount: 2000,
        mpOrderId: 'mp-1',
        idempotencyKey: 'idem-1',
      },
    });
    const caja = await stream(a, cashier.id);
    const mozo = await stream(a, waiter.id);
    const barra = await stream(a, bar.id);

    const approved = await approvePayment(payment, { id: 'mp-1', status: 'processed', externalReference: null, totalAmount: 2000, paymentId: 'p-1' });
    expect(approved).toBe(true);

    const text = await caja.read((t) => t.includes('event: payment-confirmed'));
    expect(dataOf(text, 'payment-confirmed')).toMatchObject({ orderId: order.id, ticketNumber: 9001 });
    await mozo.read((t) => t.includes('event: payment-confirmed'));
    await barra.expectNo('payment-confirmed');
  });
});
