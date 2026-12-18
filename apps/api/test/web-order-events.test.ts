import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { notifyWebOrderCreated, onWebOrderCreated, type WebOrderNotification } from '../src/application/web-order-events.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createOperatorProfile, createTenant, PASSWORD, PIN, resetDatabase, type TenantFixture } from './helpers.js';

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

let server: Server;
let base: string;
let a: TenantFixture;
let b: TenantFixture;
const aborts: AbortController[] = [];

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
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

async function login(fixture: TenantFixture, profileId = fixture.profileId): Promise<string> {
  const jar: string[] = [];
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: jar.join('; ') },
      body: JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) jar.push(c.split(';')[0]!);
    expect(res.status).toBe(200);
  };
  await post('/api/tenants/login', { email: fixture.email, password: PASSWORD });
  await post('/api/profiles/pin-login', { profileId, pin: PIN });
  return jar.join('; ');
}

/** Opens the stream and resolves once the server confirmed it is connected. */
async function openStream(cookie: string | null) {
  const controller = new AbortController();
  aborts.push(controller);
  const res = await fetch(`${base}/api/events`, {
    headers: cookie ? { Cookie: cookie } : {},
    signal: controller.signal,
  });
  let buffer = '';
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  const read = async (until: (text: string) => boolean, ms = 3000) => {
    const deadline = Date.now() + ms;
    while (!until(buffer)) {
      if (!reader || Date.now() > deadline) throw new Error(`timeout; got: ${JSON.stringify(buffer)}`);
      const chunk = await Promise.race([
        reader.read(),
        new Promise<null>((r) => setTimeout(() => r(null), 200)),
      ]);
      if (chunk && !chunk.done) buffer += decoder.decode(chunk.value);
    }
    return buffer;
  };
  /** Resolves 'closed' when the server ends the stream, 'still open' otherwise. */
  const closedWithin = async (ms: number) =>
    Promise.race([
      (async () => {
        for (;;) {
          const chunk = await reader!.read();
          if (chunk.done) return 'closed';
        }
      })(),
      new Promise<string>((r) => setTimeout(() => r('still open'), ms)),
    ]);
  return { res, read, controller, closedWithin };
}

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
