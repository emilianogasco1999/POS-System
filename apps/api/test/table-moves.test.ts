import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTable, createTenant, loginOperator, makePremium, resetDatabase, type TenantFixture } from './helpers.js';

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

const line = (quantity: number, note?: string) => ({ productId: a.productId, quantity, note });

async function openWith(agent: Awaited<ReturnType<typeof loginOperator>>, tableId: number, items: ReturnType<typeof line>[]) {
  const res = await agent.post(`/api/tables/${tableId}/open`).send({ items });
  expect(res.status).toBe(201);
  return res.body.data as { id: number; items: Array<{ id: number }> };
}

describe('S2.1 move items between tables', () => {
  it('moves 2 of 3 lines from Mesa 3 to Mesa 5 and both totals are updated', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(1), line(1), line(1)]);
    const o5 = await openWith(agent, m5.id, [line(1)]);

    const res = await agent.post(`/api/tables/orders/${o3.id}/move`).send({
      targetTableId: m5.id,
      items: [
        { itemId: o3.items[0]!.id, quantity: 1 },
        { itemId: o3.items[1]!.id, quantity: 1 },
      ],
    });
    expect(res.status).toBe(200);
    expect(Number(res.body.data.source.totalAmount)).toBe(1000);
    expect(Number(res.body.data.target.totalAmount)).toBe(3000);
    expect(res.body.data.target.id).toBe(o5.id);
    expect(res.body.data.target.items).toHaveLength(3);

    const map = await agent.get('/api/tables');
    const byName = Object.fromEntries(map.body.data.tables.map((t: { name: string; order: { total: number } }) => [t.name, t.order.total]));
    expect(byName).toMatchObject({ 'Mesa 3': 1000, 'Mesa 5': 3000 });
  });

  it('moves part of a line quantity keeping snapshots, note and prep status', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(3, 'sin hielo')]);
    await prisma.orderItem.update({ where: { id: o3.items[0]!.id }, data: { prepStatus: 'ready' } });
    const o5 = await openWith(agent, m5.id, []);

    const res = await agent
      .post(`/api/tables/orders/${o3.id}/move`)
      .send({ targetOrderId: o5.id, items: [{ itemId: o3.items[0]!.id, quantity: 2 }] });
    expect(res.status).toBe(200);
    const { source, target } = res.body.data;
    expect(source.items).toHaveLength(1);
    expect(source.items[0]).toMatchObject({ quantity: 1, prepStatus: 'ready' });
    expect(Number(source.items[0].subtotal)).toBe(1000);
    expect(Number(source.totalAmount)).toBe(1000);
    expect(target.items).toHaveLength(1);
    expect(target.items[0]).toMatchObject({
      quantity: 2,
      note: 'sin hielo',
      station: 'bar',
      prepStatus: 'ready',
      productId: a.productId,
      productNameSnapshot: source.items[0].productNameSnapshot,
    });
    expect(Number(target.items[0].unitPrice)).toBe(1000);
    expect(Number(target.totalAmount)).toBe(2000);
  });

  it('moving to a free table opens it; an account can be the target too', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(2)]);

    const res = await agent
      .post(`/api/tables/orders/${o3.id}/move`)
      .send({ targetTableId: m5.id, items: [{ itemId: o3.items[0]!.id, quantity: 1 }] });
    expect(res.status).toBe(200);
    expect(res.body.data.target).toMatchObject({ tableId: m5.id, status: 'open', cashShiftId: null });
    expect(Number(res.body.data.target.totalAmount)).toBe(1000);

    const account = await agent.post('/api/tables/accounts').send({ accountName: 'Juan' });
    const toAccount = await agent.post(`/api/tables/orders/${o3.id}/move`).send({
      targetOrderId: account.body.data.id,
      items: [{ itemId: o3.items[0]!.id, quantity: 1 }],
    });
    expect(toAccount.status).toBe(200);
    // Everything left the source: its empty order is deleted and its table is free again.
    expect(toAccount.body.data.source).toBeNull();
    expect(await prisma.order.count({ where: { id: o3.id } })).toBe(0);
    const map = await agent.get('/api/tables');
    expect(map.body.data.tables.find((t: { id: number }) => t.id === m3.id)).toMatchObject({ status: 'free', order: null });
  });

  it('moving every item out of a named account deletes the empty account, and a partial move keeps the source', async () => {
    const agent = await loginOperator(app, a);
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const account = await agent.post('/api/tables/accounts').send({ accountName: 'Juan', items: [line(2)] });
    const accountId = account.body.data.id as number;
    const itemId = account.body.data.items[0].id as number;

    const partial = await agent
      .post(`/api/tables/orders/${accountId}/move`)
      .send({ targetTableId: m5.id, items: [{ itemId, quantity: 1 }] });
    expect(partial.status).toBe(200);
    expect(partial.body.data.source).toMatchObject({ id: accountId, status: 'open' });

    const rest = await agent
      .post(`/api/tables/orders/${accountId}/move`)
      .send({ targetTableId: m5.id, items: [{ itemId, quantity: 1 }] });
    expect(rest.status).toBe(200);
    expect(rest.body.data.source).toBeNull();
    expect(rest.body.data.target.items).toHaveLength(2);
    const map = await agent.get('/api/tables');
    expect(map.body.data.accounts).toEqual([]);
    // The web panel reloads the order it shows after every `tables-changed` hint and relies on this 404 to
    // tell that the order is gone (it closes instead of reporting an error).
    const gone = await agent.get(`/api/tables/orders/${accountId}`);
    expect(gone.status).toBe(404);
  });

  it('validates the request: quantity, foreign items, same target, both targets', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(1)]);
    const o5 = await openWith(agent, m5.id, [line(1)]);
    const itemId = o3.items[0]!.id;

    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetTableId: m5.id, items: [{ itemId, quantity: 2 }] })).status).toBe(400);
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetTableId: m5.id, items: [{ itemId: o5.items[0]!.id, quantity: 1 }] })).status).toBe(404);
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetOrderId: o3.id, items: [{ itemId, quantity: 1 }] })).status).toBe(400);
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetOrderId: o5.id, targetTableId: m5.id, items: [{ itemId, quantity: 1 }] })).status).toBe(400);
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ items: [{ itemId, quantity: 1 }] })).status).toBe(400);
  });

  it('is refused with a pending QR attempt (PAYMENT_IN_PROGRESS) on the source or the target', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(1)]);
    const o5 = await openWith(agent, m5.id, [line(1)]);
    const body = { targetOrderId: o5.id, items: [{ itemId: o3.items[0]!.id, quantity: 1 }] };

    for (const orderId of [o3.id, o5.id]) {
      const attempt = await prisma.payment.create({
        data: { tenantId: a.tenantId, orderId, method: 'mp_qr', status: 'pending', amount: 1000, idempotencyKey: `k-${orderId}` },
      });
      const res = await agent.post(`/api/tables/orders/${o3.id}/move`).send(body);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PAYMENT_IN_PROGRESS');
      await prisma.payment.update({ where: { id: attempt.id }, data: { status: 'cancelled' } });
    }
    // The source keeps a cancelled QR attempt, so it cannot be deleted: it is cancelled and its table is released.
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send(body)).status).toBe(200);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: o3.id } })).toMatchObject({ status: 'cancelled' });
    const map = await agent.get('/api/tables');
    expect(map.body.data.tables.find((t: { id: number }) => t.id === m3.id)).toMatchObject({ status: 'free', order: null });
  });

  it('is refused while a split exists (SPLIT_IN_PROGRESS), on the source or the target', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(2)]);
    const o5 = await openWith(agent, m5.id, [line(2)]);
    const body = { targetOrderId: o5.id, items: [{ itemId: o3.items[0]!.id, quantity: 1 }] };

    await agent.post(`/api/tables/orders/${o3.id}/split`).send({ parts: 2 });
    const fromSplit = await agent.post(`/api/tables/orders/${o3.id}/move`).send(body);
    expect(fromSplit.status).toBe(409);
    expect(fromSplit.body.code).toBe('SPLIT_IN_PROGRESS');

    await agent.delete(`/api/tables/orders/${o3.id}/split`);
    await agent.post(`/api/tables/orders/${o5.id}/split`).send({ parts: 2 });
    const toSplit = await agent.post(`/api/tables/orders/${o3.id}/move`).send(body);
    expect(toSplit.status).toBe(409);
    expect(toSplit.body.code).toBe('SPLIT_IN_PROGRESS');
  });

  it('is refused for orders that are not open and for foreign tenants', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(1)]);
    const o5 = await openWith(agent, m5.id, [line(1)]);
    const body = { targetOrderId: o5.id, items: [{ itemId: o3.items[0]!.id, quantity: 1 }] };

    const b = await createTenant('b');
    await makePremium(b.tenantId);
    const foreignTable = await createTable(b.tenantId, 'Mesa X');
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetTableId: foreignTable.id, items: body.items })).status).toBe(404);

    await prisma.order.update({ where: { id: o5.id }, data: { status: 'cancelled' } });
    expect((await agent.post(`/api/tables/orders/${o3.id}/move`).send(body)).status).toBe(409);
  });

  it('crossed concurrent moves do not deadlock and keep every line', async () => {
    const agent = await loginOperator(app, a);
    const m3 = await createTable(a.tenantId, 'Mesa 3');
    const m5 = await createTable(a.tenantId, 'Mesa 5');
    const o3 = await openWith(agent, m3.id, [line(1), line(1)]);
    const o5 = await openWith(agent, m5.id, [line(1), line(1)]);

    const [r1, r2] = await Promise.all([
      agent.post(`/api/tables/orders/${o3.id}/move`).send({ targetOrderId: o5.id, items: [{ itemId: o3.items[0]!.id, quantity: 1 }] }),
      agent.post(`/api/tables/orders/${o5.id}/move`).send({ targetOrderId: o3.id, items: [{ itemId: o5.items[0]!.id, quantity: 1 }] }),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const [s, t] = await Promise.all([
      prisma.order.findUniqueOrThrow({ where: { id: o3.id }, include: { items: true } }),
      prisma.order.findUniqueOrThrow({ where: { id: o5.id }, include: { items: true } }),
    ]);
    expect(s.items.length + t.items.length).toBe(4);
    expect(Number(s.totalAmount)).toBe(s.items.length * 1000);
    expect(Number(t.totalAmount)).toBe(t.items.length * 1000);
  });
});
