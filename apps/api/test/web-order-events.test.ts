import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifyWebOrderCreated, onWebOrderCreated, type WebOrderNotification } from '../src/application/web-order-events.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createOperatorProfile, createTenant, resetDatabase, type TenantFixture } from './helpers.js';
import { loginCookie, openStream as openStreamAt, startSseServer, type SseServer } from './sse-harness.js';

const sample: WebOrderNotification = {
  id: 1,
  ticketNumber: 10,
  fulfillment: 'pickup',
  customerName: 'Ana',
  totalAmount: 2000,
  itemsCount: 2,
  createdAt: new Date('2026-12-18T12:00:00Z').toISOString(),
};

describe('web order events (in-process)', () => {
  it('delivers an event to subscribers until they unsubscribe', () => {
    const seen: number[] = [];
    const off = onWebOrderCreated((e) => seen.push(e.order.id));
    notifyWebOrderCreated({ tenantId: 1, order: sample });
    off();
    notifyWebOrderCreated({ tenantId: 1, order: { ...sample, id: 2 } });
    expect(seen).toEqual([1]);
  });

  it('a failing listener never breaks the publisher nor the other listeners', () => {
    const seen: number[] = [];
    const offBad = onWebOrderCreated(() => {
      throw new Error('boom');
    });
    const offGood = onWebOrderCreated((e) => seen.push(e.order.id));
    expect(() => notifyWebOrderCreated({ tenantId: 1, order: sample })).not.toThrow();
    offBad();
    offGood();
    expect(seen).toEqual([1]);
  });
});

let sse: SseServer;
let base: string;
let a: TenantFixture;
let b: TenantFixture;
const aborts: AbortController[] = [];

beforeAll(async () => {
  sse = await startSseServer();
  base = sse.base;
});

afterAll(async () => {
  sse.close();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  for (const t of [a, b]) {
    await prisma.tenant.update({ where: { id: t.tenantId }, data: { whatsappNumber: '5491155551234' } });
  }
});

afterEach(() => {
  for (const c of aborts.splice(0)) c.abort();
});

const login = (fixture: TenantFixture, profileId = fixture.profileId) => loginCookie(base, fixture, profileId);
const openStream = (cookie: string | null) => openStreamAt(base, cookie, aborts);

const placeOrder = async (slug: string, productId: number, name = 'Ana Pérez') => {
  const res = await fetch(`${base}/api/public/menu/${slug}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: name,
      customerPhone: '+54 9 11 5555-1234',
      fulfillment: 'delivery',
      deliveryAddress: 'Alberdi 123',
      items: [{ productId, quantity: 2 }],
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()).data as { id: number; ticketNumber: number };
};

describe('S1 GET /api/events', () => {
  it('requires a business session and an operator', async () => {
    const anon = await fetch(`${base}/api/events`);
    expect(anon.status).toBe(401);
  });

  it('streams a web-order event with the order summary when a web order is created', async () => {
    const cookie = await login(a);
    const stream = await openStream(cookie);
    expect(stream.res.status).toBe(200);
    expect(stream.res.headers.get('content-type')).toContain('text/event-stream');
    expect(stream.res.headers.get('cache-control')).toContain('no-cache');
    await stream.read((t) => t.includes(': connected'));

    const order = await placeOrder('bar-a', a.productId);
    const text = await stream.read((t) => t.includes('event: web-order'));
    expect(text).toContain(`id: ${order.id}`);
    const data = JSON.parse(text.split('\n').find((l) => l.startsWith('data: '))!.slice(6));
    expect(data).toMatchObject({
      id: order.id,
      ticketNumber: order.ticketNumber,
      fulfillment: 'delivery',
      customerName: 'Ana Pérez',
      totalAmount: 2000,
      itemsCount: 2,
    });
    expect(typeof data.createdAt).toBe('string');
  });

  it('ends the stream when the operator logs out', async () => {
    const cookie = await login(a);
    const stream = await openStream(cookie);
    await stream.read((t) => t.includes(': connected'));
    const out = await fetch(`${base}/api/profiles/logout`, { method: 'POST', headers: { Cookie: cookie } });
    expect(out.status).toBe(204);
    expect(await stream.closedWithin(2000)).toBe('closed');
  });

  it("never leaks another business's orders", async () => {
    const stream = await openStream(await login(b));
    await stream.read((t) => t.includes(': connected'));
    await placeOrder('bar-a', a.productId, 'Only for A');
    const mine = await placeOrder('bar-b', b.productId, 'For B');
    const text = await stream.read((t) => t.includes('event: web-order'));
    expect(text).toContain(`id: ${mine.id}`);
    expect(text).not.toContain('Only for A');
  });

  it('does not send web orders to an operator without web_orders.view (Mozo)', async () => {
    const mozo = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Nico');
    const stream = await openStream(await login(a, mozo.id));
    await stream.read((t) => t.includes(': connected'));
    await placeOrder('bar-a', a.productId);
    await expect(stream.read((t) => t.includes('event: web-order'), 600)).rejects.toThrow('timeout');
  });
});
