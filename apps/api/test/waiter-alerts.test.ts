import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { onItemsReady, type ItemsReadyEvent } from '../src/application/item-events.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTable,
  createTenant,
  loginOperator,
  makePremium,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';

const app = createApp();
let a: TenantFixture;
let burgerId: number;
let unsubscribe: (() => void) | undefined;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await makePremium(a.tenantId);
  const burger = await prisma.product.create({
    data: { tenantId: a.tenantId, categoryId: a.categoryId, name: 'Hamburguesa', price: 5000, station: 'kitchen' },
  });
  burgerId = burger.id;
});

afterEach(() => {
  unsubscribe?.();
  unsubscribe = undefined;
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function loginAs(roleName: string, name: string) {
  const profile = await createOperatorProfile(a.tenantId, a.roles[roleName]!.id, name);
  return { agent: await loginOperator(app, { ...a, profileId: profile.id }), profileId: profile.id };
}

type Alert = {
  itemId: number;
  orderId: number;
  tableId: number | null;
  tableName: string | null;
  area: string | null;
  accountName: string | null;
  productName: string;
  quantity: number;
  readyAt: string;
};
const alertsOf = async (agent: Awaited<ReturnType<typeof loginAs>>['agent']) =>
  (await agent.get('/api/tables/alerts')).body.data.alerts as Alert[];

/** A waiter takes and confirms a table order with a beer (bar) and a burger (kitchen). */
async function takeOrder(waiter: Awaited<ReturnType<typeof loginAs>>['agent'], tableName = 'Mesa 1', area = 'Salón') {
  const table = await createTable(a.tenantId, tableName, area);
  const opened = await waiter.post(`/api/tables/${table.id}/open`).send({
    items: [
      { productId: a.productId, quantity: 2 },
      { productId: burgerId, quantity: 1 },
    ],
  });
  expect(opened.status).toBe(201);
  const orderId = opened.body.data.id as number;
  await waiter.post(`/api/tables/orders/${orderId}/send`);
  const items = (await waiter.get(`/api/tables/orders/${orderId}`)).body.data.items as Array<{ id: number; station: string }>;
  return { table, orderId, beer: items.find((i) => i.station === 'bar')!, burger: items.find((i) => i.station === 'kitchen')! };
}

describe('S6 ready alerts go to the waiter who loaded the item', () => {
  it('lists the ready items of the waiter that loaded them, with table, area and product', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const { table, orderId, beer } = await takeOrder(nico.agent, 'Mesa 7', 'Terraza');

    expect(await alertsOf(nico.agent)).toEqual([]);
    expect((await barra.agent.post(`/api/kds/items/${beer.id}/ready`)).status).toBe(204);

    const alerts = await alertsOf(nico.agent);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      itemId: beer.id,
      orderId,
      tableId: table.id,
      tableName: 'Mesa 7',
      area: 'Terraza',
      accountName: null,
      quantity: 2,
    });
    expect(alerts[0]!.productName).toContain('Cerveza');
    expect(typeof alerts[0]!.readyAt).toBe('string');
  });

  it('another waiter, or the admin who did not load the item, gets no alert', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const sol = await loginAs('Mozo', 'Sol');
    const barra = await loginAs('Barra', 'Juli');
    const admin = await loginOperator(app, a);
    const { beer } = await takeOrder(nico.agent);
    await barra.agent.post(`/api/kds/items/${beer.id}/ready`);

    expect(await alertsOf(sol.agent)).toEqual([]);
    expect(await alertsOf(admin)).toEqual([]);
  });

  it('items added by two waiters to the same table alert each one for their own items', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const sol = await loginAs('Mozo', 'Sol');
    const barra = await loginAs('Barra', 'Juli');
    const { orderId, beer } = await takeOrder(nico.agent);
    await sol.agent.post(`/api/orders/${orderId}/items`).send({ items: [{ productId: a.productId, quantity: 1 }] });
    await sol.agent.post(`/api/tables/orders/${orderId}/send`);
    const solItem = (await sol.agent.get(`/api/tables/orders/${orderId}`)).body.data.items.find(
      (i: { addedById: number }) => i.addedById === sol.profileId,
    ) as { id: number };

    await barra.agent.post(`/api/kds/items/${beer.id}/ready`);
    await barra.agent.post(`/api/kds/items/${solItem.id}/ready`);
    expect((await alertsOf(nico.agent)).map((x) => x.itemId)).toEqual([beer.id]);
    expect((await alertsOf(sol.agent)).map((x) => x.itemId)).toEqual([solItem.id]);
  });

  it('an alert goes away once the item is delivered or its order is no longer open', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const { orderId, beer, burger } = await takeOrder(nico.agent);
    await barra.agent.post(`/api/kds/items/${beer.id}/ready`);
    await prisma.orderItem.update({ where: { id: burger.id }, data: { prepStatus: 'ready', readyAt: new Date() } });
    expect(await alertsOf(nico.agent)).toHaveLength(2);

    expect((await nico.agent.post(`/api/kds/items/${beer.id}/delivered`)).status).toBe(204);
    expect((await alertsOf(nico.agent)).map((x) => x.itemId)).toEqual([burger.id]);

    await prisma.order.update({ where: { id: orderId }, data: { status: 'cancelled' } });
    expect(await alertsOf(nico.agent)).toEqual([]);
  });

  it('named accounts alert with the account name and no table', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const account = await nico.agent.post('/api/tables/accounts').send({ accountName: 'Barra - Juan', items: [{ productId: a.productId, quantity: 1 }] });
    await nico.agent.post(`/api/tables/orders/${account.body.data.id}/send`);
    await barra.agent.post(`/api/kds/orders/${account.body.data.id}/ready?station=bar`).send({});

    const alerts = await alertsOf(nico.agent);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ tableId: null, tableName: null, area: null, accountName: 'Barra - Juan' });
  });

  it('answers 304 to an unchanged poll and a fresh body when something became ready', async () => {
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const { beer, burger } = await takeOrder(nico.agent);
    await barra.agent.post(`/api/kds/items/${beer.id}/ready`);

    const first = await nico.agent.get('/api/tables/alerts');
    expect(first.status).toBe(200);
    const etag = first.headers.etag as string;
    expect(etag).toBeTruthy();
    expect((await nico.agent.get('/api/tables/alerts').set('If-None-Match', etag)).status).toBe(304);

    await prisma.orderItem.update({ where: { id: burger.id }, data: { prepStatus: 'ready', readyAt: new Date() } });
    const changed = await nico.agent.get('/api/tables/alerts').set('If-None-Match', etag);
    expect(changed.status).toBe(200);
    expect(changed.body.data.alerts).toHaveLength(2);
  });

  it('needs a table permission (403) and the premium plan', async () => {
    const barra = await loginAs('Barra', 'Juli');
    expect((await barra.agent.get('/api/tables/alerts')).status).toBe(403);
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { plan: 'standard' } });
    const nico = await loginAs('Mozo', 'Nico');
    const res = await nico.agent.get('/api/tables/alerts');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_REQUIRED');
  });
});

describe('S7 notifyItemsReady seam', () => {
  it('publishes the ids when an item, or a whole station of an order, is marked ready', async () => {
    const events: ItemsReadyEvent[] = [];
    unsubscribe = onItemsReady((event) => events.push(event));
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const { orderId, beer } = await takeOrder(nico.agent);

    await barra.agent.post(`/api/kds/items/${beer.id}/ready`);
    expect(events).toEqual([{ tenantId: a.tenantId, itemIds: [beer.id] }]);

    const cocina = await loginAs('Cocina', 'Rami');
    await cocina.agent.post(`/api/kds/orders/${orderId}/ready?station=kitchen`).send({});
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ tenantId: a.tenantId });
    expect(events[1]!.itemIds).toHaveLength(1);
  });

  it('does not publish when nothing changed (409) and a failing listener never breaks the request', async () => {
    const events: ItemsReadyEvent[] = [];
    const stopCounting = onItemsReady((event) => events.push(event));
    const stopBroken = onItemsReady(() => {
      throw new Error('listener down');
    });
    unsubscribe = () => {
      stopCounting();
      stopBroken();
    };
    const nico = await loginAs('Mozo', 'Nico');
    const barra = await loginAs('Barra', 'Juli');
    const { beer } = await takeOrder(nico.agent);

    expect((await barra.agent.post(`/api/kds/items/${beer.id}/ready`)).status).toBe(204);
    expect(events).toHaveLength(1);
    expect((await barra.agent.post(`/api/kds/items/${beer.id}/ready`)).status).toBe(409);
    expect(events).toHaveLength(1);
  });
});
