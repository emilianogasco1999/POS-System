import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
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

const app = createApp();
let a: TenantFixture;
let burgerId: number;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await makePremium(a.tenantId);
  const burger = await prisma.product.create({
    data: { tenantId: a.tenantId, categoryId: a.categoryId, name: 'Hamburguesa', price: 5000, station: 'kitchen' },
  });
  burgerId = burger.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

type Ticket = { orderId: number; label: string; waitingMinutes: number; items: Array<{ id: number; productName: string; note: string | null }> };

/** Opens "Mesa 1" with one beer (bar, with a note) and one burger (kitchen). */
async function openMesaWithBeerAndBurger(agent: Awaited<ReturnType<typeof loginOperator>>) {
  const table = await createTable(a.tenantId, 'Mesa 1');
  const res = await agent.post(`/api/tables/${table.id}/open`).send({
    items: [
      { productId: a.productId, quantity: 2, note: 'sin hielo' },
      { productId: burgerId, quantity: 1 },
    ],
  });
  expect(res.status).toBe(201);
  // The comanda only reaches the kitchen/bar once the waiter confirms the order.
  await agent.post(`/api/tables/orders/${res.body.data.id}/send`);
  return res.body.data as { id: number; items: Array<{ id: number; station: string }> };
}

async function loginAs(roleName: string, name: string) {
  const profile = await createOperatorProfile(a.tenantId, a.roles[roleName]!.id, name);
  return loginOperator(app, { ...a, profileId: profile.id });
}

describe('plan and permission gates', () => {
  it('answers 403 PLAN_REQUIRED to a standard tenant', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { plan: 'standard' } });
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/kds?station=bar');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_REQUIRED');
  });

  it('a bar-only role reads the bar but not the kitchen (403)', async () => {
    const barra = await loginAs('Barra', 'Barman');
    expect((await barra.get('/api/kds?station=bar')).status).toBe(200);
    const kitchen = await barra.get('/api/kds?station=kitchen');
    expect(kitchen.status).toBe(403);
    expect(kitchen.body.code).toBe('PERMISSION_REQUIRED');
  });

  it('rejects a missing or unknown station with 400', async () => {
    const agent = await loginOperator(app, a);
    expect((await agent.get('/api/kds')).status).toBe(400);
    expect((await agent.get('/api/kds?station=patio')).status).toBe(400);
  });
});

describe('S3.1 comandas per station', () => {
  it('the beer shows on the bar screen and the burger on the kitchen screen', async () => {
    const agent = await loginOperator(app, a);
    await openMesaWithBeerAndBurger(agent);

    const bar = await agent.get('/api/kds?station=bar');
    expect(bar.status).toBe(200);
    const barTickets: Ticket[] = bar.body.data.tickets;
    expect(barTickets).toHaveLength(1);
    expect(barTickets[0]!.items.map((i) => i.productName)).toEqual([`Cerveza a`]);

    const kitchen = await agent.get('/api/kds?station=kitchen');
    const kitchenTickets: Ticket[] = kitchen.body.data.tickets;
    expect(kitchenTickets).toHaveLength(1);
    expect(kitchenTickets[0]!.items.map((i) => i.productName)).toEqual(['Hamburguesa']);
  });

  it('counter sale items also appear', async () => {
    const agent = await loginOperator(app, a);
    const cashShiftId = await openShiftFor(a);
    const sale = await agent
      .post('/api/orders')
      .send({ cashRegisterId: a.cashRegisterId, cashShiftId, items: [{ productId: burgerId, quantity: 1 }], paymentMethod: 'cash' });
    expect(sale.status).toBe(201);
    const res = await agent.get('/api/kds?station=kitchen');
    const tickets: Ticket[] = res.body.data.tickets;
    expect(tickets).toHaveLength(1);
    expect(tickets[0]!.label).toBe(`Mostrador #${sale.body.data.ticketNumber}`);
  });

  it('does not show backfilled (delivered) items nor cancelled orders', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    await prisma.orderItem.updateMany({
      where: { orderId: order.id, station: 'kitchen' },
      data: { prepStatus: 'delivered', deliveredAt: new Date() },
    });
    expect((await agent.get('/api/kds?station=kitchen')).body.data.tickets).toEqual([]);

    await prisma.order.update({ where: { id: order.id }, data: { status: 'cancelled' } });
    expect((await agent.get('/api/kds?station=bar')).body.data.tickets).toEqual([]);
  });

  it('orders tickets by oldest sent item first', async () => {
    const agent = await loginOperator(app, a);
    const t1 = await createTable(a.tenantId, 'Mesa 1');
    const t2 = await createTable(a.tenantId, 'Mesa 2');
    const first = await agent.post(`/api/tables/${t1.id}/open`).send({ items: [{ productId: a.productId, quantity: 1 }] });
    const second = await agent.post(`/api/tables/${t2.id}/open`).send({ items: [{ productId: a.productId, quantity: 1 }] });
    await agent.post(`/api/tables/orders/${first.body.data.id}/send`);
    await agent.post(`/api/tables/orders/${second.body.data.id}/send`);
    // Make the second table's item the oldest.
    await prisma.orderItem.updateMany({
      where: { orderId: second.body.data.id },
      data: { sentAt: new Date(Date.now() - 15 * 60_000) },
    });
    const tickets: Ticket[] = (await agent.get('/api/kds?station=bar')).body.data.tickets;
    expect(tickets.map((t) => t.orderId)).toEqual([second.body.data.id, first.body.data.id]);
    expect(tickets[0]!.waitingMinutes).toBeGreaterThanOrEqual(15);
  });
});

describe('S3.3 comanda card', () => {
  it('shows table name, items, notes and waiting time; named accounts use the account name', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    await prisma.orderItem.updateMany({
      where: { orderId: order.id },
      data: { sentAt: new Date(Date.now() - 7 * 60_000) },
    });
    const account = await agent
      .post('/api/tables/accounts')
      .send({ accountName: 'Barra - Juan', items: [{ productId: a.productId, quantity: 1 }] });
    await agent.post(`/api/tables/orders/${account.body.data.id}/send`);

    const tickets: Ticket[] = (await agent.get('/api/kds?station=bar')).body.data.tickets;
    const mesa = tickets.find((t) => t.label === 'Mesa 1')!;
    expect(mesa).toBeDefined();
    expect(mesa.waitingMinutes).toBeGreaterThanOrEqual(7);
    expect(mesa.items[0]).toMatchObject({ note: 'sin hielo', quantity: 2 });
    expect(tickets.map((t) => t.label)).toContain('Barra - Juan');
  });
});

describe('S3.2 ready and delivered', () => {
  it('marking an item ready removes it from pending and the table order shows ready', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    const beer = order.items.find((i) => i.station === 'bar')!;

    const res = await agent.post(`/api/kds/items/${beer.id}/ready`);
    expect(res.status).toBe(204);

    const board = (await agent.get('/api/kds?station=bar')).body.data;
    expect(board.tickets).toEqual([]);
    expect(board.recentlyReady).toHaveLength(1);
    expect(board.recentlyReady[0]).toMatchObject({ id: beer.id, label: 'Mesa 1' });

    const detail = await agent.get(`/api/tables/orders/${order.id}`);
    const seen = detail.body.data.items.find((i: { id: number }) => i.id === beer.id);
    expect(seen.prepStatus).toBe('ready');
    expect(seen.readyAt).toBeTruthy();

    // The kitchen item is untouched.
    const burger = detail.body.data.items.find((i: { station: string }) => i.station === 'kitchen');
    expect(burger.prepStatus).toBe('pending');
  });

  it('a second ready on the same item is 409; a foreign tenant item is 404', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    const beer = order.items.find((i) => i.station === 'bar')!;
    expect((await agent.post(`/api/kds/items/${beer.id}/ready`)).status).toBe(204);
    const again = await agent.post(`/api/kds/items/${beer.id}/ready`);
    expect(again.status).toBe(409);

    const b = await createTenant('b');
    await makePremium(b.tenantId);
    const bAgent = await loginOperator(app, b);
    expect((await bAgent.post(`/api/kds/items/${beer.id}/ready`)).status).toBe(404);
    expect((await bAgent.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(404);
    expect((await bAgent.post(`/api/kds/orders/${order.id}/ready?station=bar`)).status).toBe(404);
  });

  it('marking ready needs the station permission of the item', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    const burger = order.items.find((i) => i.station === 'kitchen')!;
    const barra = await loginAs('Barra', 'Barman');
    const res = await barra.post(`/api/kds/items/${burger.id}/ready`);
    expect(res.status).toBe(403);
    expect((await prisma.orderItem.findUniqueOrThrow({ where: { id: burger.id } })).prepStatus).toBe('pending');
  });

  it('"Todo listo" marks every pending item of that station in the order', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({
      items: [
        { productId: a.productId, quantity: 1 },
        { productId: a.productId, quantity: 1, note: 'otra' },
        { productId: burgerId, quantity: 1 },
      ],
    });
    const orderId = opened.body.data.id;
    await agent.post(`/api/tables/orders/${orderId}/send`);
    const res = await agent.post(`/api/kds/orders/${orderId}/ready?station=bar`);
    expect(res.status).toBe(200);
    expect(res.body.data.updated).toBe(2);
    expect((await agent.get('/api/kds?station=bar')).body.data.tickets).toEqual([]);
    expect((await agent.get('/api/kds?station=kitchen')).body.data.tickets).toHaveLength(1);
    expect((await agent.post(`/api/kds/orders/${orderId}/ready?station=bar`)).status).toBe(409);
  });

  it('a non-object JSON body is a 400, not a 500, and an empty object body still works', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [{ productId: a.productId, quantity: 1 }] });
    const orderId = opened.body.data.id;
    await agent.post(`/api/tables/orders/${orderId}/send`);
    const bad = await agent
      .post(`/api/kds/orders/${orderId}/ready?station=bar`)
      .set('Content-Type', 'application/json')
      .send('null');
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: 'Invalid JSON body' });
    const ok = await agent.post(`/api/kds/orders/${orderId}/ready?station=bar`).send({});
    expect(ok.status).toBe(200);
    expect(ok.body.data.updated).toBe(1);
  });

  it('the waiter marks a ready item delivered; pending or delivered items are 409', async () => {
    const agent = await loginOperator(app, a);
    const order = await openMesaWithBeerAndBurger(agent);
    const beer = order.items.find((i) => i.station === 'bar')!;

    expect((await agent.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(409);
    await agent.post(`/api/kds/items/${beer.id}/ready`);

    const mozo = await loginAs('Mozo', 'Mozo');
    expect((await mozo.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(204);
    const row = await prisma.orderItem.findUniqueOrThrow({ where: { id: beer.id } });
    expect(row.prepStatus).toBe('delivered');
    expect(row.deliveredAt).not.toBeNull();
    expect((await mozo.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(409);

    const barra = await loginAs('Barra', 'Barman');
    expect((await barra.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(403);
  });
});
