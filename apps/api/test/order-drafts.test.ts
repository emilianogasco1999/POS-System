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

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await makePremium(a.tenantId);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const line = (quantity = 1) => ({ productId: a.productId, quantity });

async function openWithDraft(quantity = 2) {
  const agent = await loginOperator(app, a);
  const table = await createTable(a.tenantId, 'Mesa 1');
  const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [line(quantity)] });
  expect(opened.status).toBe(201);
  const order = opened.body.data as { id: number; items: Array<{ id: number; prepStatus: string }> };
  return { agent, table, order };
}

describe('S3 items wait as draft until the order is confirmed', () => {
  it('table and account items are drafts, recorded with who loaded them, and invisible to the KDS', async () => {
    const { agent, order } = await openWithDraft();
    expect(order.items[0]).toMatchObject({ prepStatus: 'draft', addedById: a.profileId });
    expect((await agent.get('/api/kds?station=bar')).body.data.tickets).toEqual([]);

    const added = await agent.post(`/api/orders/${order.id}/items`).send({ items: [line()] });
    expect(added.status).toBe(201);
    const statuses = added.body.data.items.map((i: { prepStatus: string }) => i.prepStatus);
    expect(statuses).toEqual(['draft', 'draft']);

    const account = await agent.post('/api/tables/accounts').send({ accountName: 'Barra', items: [line()] });
    expect(account.body.data.items[0].prepStatus).toBe('draft');
  });

  it('counter sales keep reaching the KDS right away', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const sale = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [line()],
    });
    expect(sale.status).toBe(201);
    expect(sale.body.data.items[0].prepStatus).toBe('pending');
  });

  it('"send" turns every draft into pending, stamps sentAt and shows the comanda to the KDS', async () => {
    const { agent, order } = await openWithDraft();
    const before = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });

    const res = await agent.post(`/api/tables/orders/${order.id}/send`);
    expect(res.status).toBe(200);
    expect(res.body.data.items[0].prepStatus).toBe('pending');
    const after = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(after.sentAt.getTime()).toBeGreaterThanOrEqual(before.sentAt.getTime());
    expect((await agent.get('/api/kds?station=bar')).body.data.tickets).toHaveLength(1);

    const again = await agent.post(`/api/tables/orders/${order.id}/send`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('NOTHING_TO_SEND');
  });

  it('sending only moves drafts: items already sent stay as they are', async () => {
    const { agent, order } = await openWithDraft();
    await agent.post(`/api/tables/orders/${order.id}/send`);
    const first = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await prisma.orderItem.update({ where: { id: first.id }, data: { prepStatus: 'ready', readyAt: new Date() } });

    await agent.post(`/api/orders/${order.id}/items`).send({ items: [line()] });
    expect((await agent.post(`/api/tables/orders/${order.id}/send`)).status).toBe(200);
    const rows = await prisma.orderItem.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
    expect(rows.map((r) => r.prepStatus)).toEqual(['ready', 'pending']);
  });

  it('send, edit and remove need orders.create, and only work on table or account orders', async () => {
    const { order } = await openWithDraft();
    const role = await prisma.role.create({
      data: { tenantId: a.tenantId, name: 'Solo mesas', permissions: { create: [{ permission: 'tables.open' }] } },
    });
    const profile = await createOperatorProfile(a.tenantId, role.id, 'Sin ventas');
    const limited = await loginOperator(app, { ...a, profileId: profile.id });
    const itemId = order.items[0]!.id;
    expect((await limited.post(`/api/tables/orders/${order.id}/send`)).status).toBe(403);
    expect((await limited.patch(`/api/tables/orders/${order.id}/items/${itemId}`).send({ quantity: 1 })).status).toBe(403);
    expect((await limited.delete(`/api/tables/orders/${order.id}/items/${itemId}`)).status).toBe(403);
  });
});

describe('S3 drafts are editable by the waiter', () => {
  it('changes the quantity of a draft and recomputes the total', async () => {
    const { agent, order } = await openWithDraft(2);
    const itemId = order.items[0]!.id;
    const res = await agent.patch(`/api/tables/orders/${order.id}/items/${itemId}`).send({ quantity: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.items[0]).toMatchObject({ quantity: 5 });
    expect(Number(res.body.data.items[0].subtotal)).toBe(5000);
    expect(Number(res.body.data.totalAmount)).toBe(5000);
  });

  it('removes a draft, and removing the last one deletes the empty order and frees the table', async () => {
    const { agent, table, order } = await openWithDraft(1);
    await agent.post(`/api/orders/${order.id}/items`).send({ items: [line()] });
    const items = (await agent.get(`/api/tables/orders/${order.id}`)).body.data.items as Array<{ id: number }>;

    const first = await agent.delete(`/api/tables/orders/${order.id}/items/${items[0]!.id}`);
    expect(first.status).toBe(200);
    expect(first.body.data.items).toHaveLength(1);
    expect(Number(first.body.data.totalAmount)).toBe(1000);

    const last = await agent.delete(`/api/tables/orders/${order.id}/items/${items[1]!.id}`);
    expect(last.status).toBe(200);
    expect(last.body.data).toBeNull();
    expect(await prisma.order.count({ where: { id: order.id } })).toBe(0);
    const map = await agent.get('/api/tables');
    expect(map.body.data.tables.find((t: { id: number }) => t.id === table.id)).toMatchObject({ status: 'free', order: null });
  });

  it('refuses to edit or remove an item that was already sent (409 ITEM_NOT_DRAFT)', async () => {
    const { agent, order } = await openWithDraft();
    const itemId = order.items[0]!.id;
    await agent.post(`/api/tables/orders/${order.id}/send`);
    const patch = await agent.patch(`/api/tables/orders/${order.id}/items/${itemId}`).send({ quantity: 1 });
    expect(patch.status).toBe(409);
    expect(patch.body.code).toBe('ITEM_NOT_DRAFT');
    expect((await agent.delete(`/api/tables/orders/${order.id}/items/${itemId}`)).status).toBe(409);
  });

  it('does not touch an item of another order or tenant (404)', async () => {
    const { agent, order } = await openWithDraft();
    const other = await agent.post('/api/tables/accounts').send({ accountName: 'Otra', items: [line()] });
    const foreignItem = other.body.data.items[0].id as number;
    expect((await agent.delete(`/api/tables/orders/${order.id}/items/${foreignItem}`)).status).toBe(404);
  });
});

describe('S3 charging waits for the confirmation', () => {
  it('a table with unsent items cannot be charged (409 UNSENT_ITEMS) until the order is confirmed', async () => {
    const { agent, order } = await openWithDraft(2);
    await openShiftFor(a);
    const charge = () =>
      agent.post(`/api/tables/orders/${order.id}/charge`).send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'card' });

    const blocked = await charge();
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('UNSENT_ITEMS');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');

    await agent.post(`/api/tables/orders/${order.id}/send`);
    expect((await charge()).status).toBe(200);
  });

  it('moving items keeps them as drafts', async () => {
    const { agent, order } = await openWithDraft(2);
    const target = await createTable(a.tenantId, 'Mesa 2');
    const itemId = order.items[0]!.id;
    const res = await agent
      .post(`/api/tables/orders/${order.id}/move`)
      .send({ targetTableId: target.id, items: [{ itemId, quantity: 1 }] });
    expect(res.status).toBe(200);
    const rows = await prisma.orderItem.findMany({ where: { tenantId: a.tenantId } });
    expect(rows.every((r) => r.prepStatus === 'draft' && r.addedById === a.profileId)).toBe(true);
  });

  it('the generic charge endpoint refuses drafts added after the register was assigned', async () => {
    const { agent, order } = await openWithDraft();
    await agent.post(`/api/tables/orders/${order.id}/send`);
    await openShiftFor(a);
    const assigned = await agent
      .post(`/api/tables/orders/${order.id}/assign-register`)
      .send({ cashRegisterId: a.cashRegisterId });
    expect(assigned.status).toBe(200);
    const added = await agent.post(`/api/orders/${order.id}/items`).send({ items: [line()] });
    expect(added.status).toBe(201);

    const blocked = await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('UNSENT_ITEMS');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');

    await agent.post(`/api/tables/orders/${order.id}/send`);
    expect((await agent.post(`/api/orders/${order.id}/charge`).send({ paymentMethod: 'cash' })).status).toBe(200);
  });
});
