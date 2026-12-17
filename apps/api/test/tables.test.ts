import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { buildOrderItems } from '../src/application/order-builder.js';
import { chargeOpenOrder, lockOrder } from '../src/application/qr-payments.js';
import { assignRegisterToTableOrder } from '../src/application/table-orders.js';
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

const item = (a: TenantFixture, quantity = 1, note?: string) => ({ productId: a.productId, quantity, note });

describe('plan gate', () => {
  it('answers 403 PLAN_REQUIRED to a standard tenant on every tables endpoint', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { plan: 'standard' } });
    const agent = await loginOperator(app, a);
    for (const res of [
      await agent.get('/api/tables'),
      await agent.get('/api/tables/config'),
      await agent.post('/api/tables/config').send({ name: 'Mesa 1' }),
      await agent.post('/api/tables/accounts').send({ accountName: 'Juan' }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PLAN_REQUIRED');
    }
  });
});

describe('S1 tables config (settings.business)', () => {
  it('creates, lists, renames and reorders tables; duplicate name is 409', async () => {
    const agent = await loginOperator(app, a);
    const created = await agent.post('/api/tables/config').send({ name: 'Mesa 1', area: 'Salón', sortOrder: 2 });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Mesa 1', area: 'Salón', sortOrder: 2, isActive: true });

    const dup = await agent.post('/api/tables/config').send({ name: 'Mesa 1' });
    expect(dup.status).toBe(409);

    const patched = await agent
      .patch(`/api/tables/config/${created.body.data.id}`)
      .send({ name: 'Mesa Uno', area: null, sortOrder: 1 });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({ name: 'Mesa Uno', area: null, sortOrder: 1 });

    await agent.post('/api/tables/config').send({ name: 'Mesa 2' });
    const clash = await agent.patch(`/api/tables/config/${created.body.data.id}`).send({ name: 'Mesa 2' });
    expect(clash.status).toBe(409);

    await agent.patch(`/api/tables/config/${created.body.data.id}`).send({ isActive: false });
    const list = await agent.get('/api/tables/config');
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.find((t: { name: string }) => t.name === 'Mesa Uno').isActive).toBe(false);
    // The map only shows active tables.
    const map = await agent.get('/api/tables');
    expect(map.body.data.tables.map((t: { name: string }) => t.name)).toEqual(['Mesa 2']);
  });

  it('does not deactivate a table that has an open order (409)', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    const res = await agent.patch(`/api/tables/config/${table.id}`).send({ isActive: false });
    expect(res.status).toBe(409);
    expect((await prisma.table.findUniqueOrThrow({ where: { id: table.id } })).isActive).toBe(true);
  });

  it("does not touch another tenant's table (404)", async () => {
    const b = await createTenant('b');
    const foreign = await createTable(b.tenantId, 'Mesa X');
    const agent = await loginOperator(app, a);
    expect((await agent.patch(`/api/tables/config/${foreign.id}`).send({ name: 'Hack' })).status).toBe(404);
    expect((await agent.post(`/api/tables/${foreign.id}/open`).send({})).status).toBe(404);
  });
});

describe('S1.1 open a table', () => {
  it('a free table becomes occupied with an open order, no register or shift', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');

    const before = await agent.get('/api/tables');
    expect(before.body.data.tables[0]).toMatchObject({ name: 'Mesa 1', status: 'free', order: null });

    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a, 2, 'sin hielo')] });
    expect(opened.status).toBe(201);
    expect(opened.body.data).toMatchObject({
      status: 'open',
      channel: 'pos',
      tableId: table.id,
      cashRegisterId: null,
      cashShiftId: null,
      createdById: a.profileId,
    });
    expect(Number(opened.body.data.totalAmount)).toBe(2000);
    expect(opened.body.data.items[0]).toMatchObject({ note: 'sin hielo', station: 'bar', prepStatus: 'draft' });

    const map = await agent.get('/api/tables');
    const entry = map.body.data.tables[0];
    expect(entry.status).toBe('occupied');
    expect(entry.order).toMatchObject({
      id: opened.body.data.id,
      ticketNumber: opened.body.data.ticketNumber,
      total: 2000,
      itemsCount: 2,
      readyCount: 0,
    });
    expect(typeof entry.order.openedAt).toBe('string');
  });

  it('opens a table without items', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const res = await agent.post(`/api/tables/${table.id}/open`).send({});
    expect(res.status).toBe(201);
    expect(Number(res.body.data.totalAmount)).toBe(0);
  });

  it('a second open of the same table is 409 TABLE_OCCUPIED', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await agent.post(`/api/tables/${table.id}/open`).send({});
    const second = await agent.post(`/api/tables/${table.id}/open`).send({});
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('TABLE_OCCUPIED');
  });

  it('concurrent opens of the same table create exactly one order', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of results.filter((r) => r.status !== 201)) {
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('TABLE_OCCUPIED');
    }
    expect(await prisma.order.count({ where: { tableId: table.id, status: 'open' } })).toBe(1);
  });

  it('refuses to open an inactive table (409)', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await prisma.table.update({ where: { id: table.id }, data: { isActive: false } });
    expect((await agent.post(`/api/tables/${table.id}/open`).send({})).status).toBe(409);
  });

  it('requires tables.open', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await prisma.rolePermission.deleteMany({ where: { permission: 'tables.open' } });
    await prisma.role.update({ where: { id: a.roles['Administrador']!.id }, data: { isSystem: false } });
    expect((await agent.post(`/api/tables/${table.id}/open`).send({})).status).toBe(403);
  });
});

describe('items on table orders', () => {
  it('POST /api/orders/:id/items works without a shift and updates the total', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const added = await agent.post(`/api/orders/${opened.body.data.id}/items`).send({ items: [item(a, 2)] });
    expect(added.status).toBe(201);
    expect(Number(added.body.data.totalAmount)).toBe(3000);
    expect(added.body.data.items).toHaveLength(2);
  });

  it('still refuses items on a pending web order without a shift', async () => {
    const agent = await loginOperator(app, a);
    const web = await prisma.order.create({
      data: { tenantId: a.tenantId, ticketNumber: 1, totalAmount: 1000, status: 'pending', channel: 'web' },
    });
    const res = await agent.post(`/api/orders/${web.id}/items`).send({ items: [item(a)] });
    expect(res.status).toBe(409);
  });

  it('keeps the closed-shift guard for a table order that already has a shift', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const shiftId = await openShiftFor(a);
    await prisma.order.update({
      where: { id: opened.body.data.id },
      data: { cashShiftId: shiftId, cashRegisterId: a.cashRegisterId },
    });
    await prisma.cashShift.update({ where: { id: shiftId }, data: { status: 'closed', closedAt: new Date() } });
    const res = await agent.post(`/api/orders/${opened.body.data.id}/items`).send({ items: [item(a)] });
    expect(res.status).toBe(409);
  });
});

describe('S1.2 charge a table', () => {
  it('assigns register and shift, pays the order and frees the table', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const shiftId = await openShiftFor(a);
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a, 2)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const orderId = opened.body.data.id as number;

    const res = await agent
      .post(`/api/tables/orders/${orderId}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'cash', cashReceived: 5000 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'paid',
      paymentMethod: 'cash',
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
    });

    const map = await agent.get('/api/tables');
    expect(map.body.data.tables[0]).toMatchObject({ status: 'free', order: null });
    // The table can be opened again.
    expect((await agent.post(`/api/tables/${table.id}/open`).send({})).status).toBe(201);
  });

  it('is 409 when the register has no open shift, and leaves the order untouched', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const res = await agent
      .post(`/api/tables/orders/${opened.body.data.id}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'cash' });
    expect(res.status).toBe(409);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: opened.body.data.id } });
    expect(order).toMatchObject({ status: 'open', cashShiftId: null, cashRegisterId: null });
  });

  it('rejects cash received lower than the total (400)', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await openShiftFor(a);
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const res = await agent
      .post(`/api/tables/orders/${opened.body.data.id}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'cash', cashReceived: 10 });
    expect(res.status).toBe(400);
  });

  it('assign-register binds the order to the open shift (for the QR flow)', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const shiftId = await openShiftFor(a);
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const res = await agent
      .post(`/api/tables/orders/${opened.body.data.id}/assign-register`)
      .send({ cashRegisterId: a.cashRegisterId });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'open', cashRegisterId: a.cashRegisterId, cashShiftId: shiftId });

    const noShift = await agent
      .post(`/api/tables/orders/${opened.body.data.id}/assign-register`)
      .send({ cashRegisterId: a.cashRegisterId + 99 });
    expect(noShift.status).toBe(409);
  });

  it('does not charge a regular POS order through the tables endpoint (404)', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const order = await prisma.order.create({
      data: {
        tenantId: a.tenantId, ticketNumber: 1, totalAmount: 1000, status: 'open',
        cashRegisterId: a.cashRegisterId, cashShiftId: shiftId,
      },
    });
    const res = await agent
      .post(`/api/tables/orders/${order.id}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'cash' });
    expect(res.status).toBe(404);
  });
});

describe('S1 named accounts', () => {
  it('opens a named account, lists it apart from tables, adds items and charges it', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const created = await agent.post('/api/tables/accounts').send({ accountName: 'Barra - Juan', items: [item(a)] });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ accountName: 'Barra - Juan', tableId: null, status: 'open', cashShiftId: null });

    const map = await agent.get('/api/tables');
    expect(map.body.data.tables).toEqual([]);
    expect(map.body.data.accounts).toHaveLength(1);
    expect(map.body.data.accounts[0]).toMatchObject({
      id: created.body.data.id,
      accountName: 'Barra - Juan',
      total: 1000,
      itemsCount: 1,
    });

    const added = await agent.post(`/api/orders/${created.body.data.id}/items`).send({ items: [item(a)] });
    expect(added.status).toBe(201);
    await agent.post(`/api/tables/orders/${created.body.data.id}/send`);

    const paid = await agent
      .post(`/api/tables/orders/${created.body.data.id}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'card' });
    expect(paid.status).toBe(200);
    expect(paid.body.data).toMatchObject({ status: 'paid', cashShiftId: shiftId });
    expect((await agent.get('/api/tables')).body.data.accounts).toEqual([]);
  });

  it('requires a non-empty account name', async () => {
    const agent = await loginOperator(app, a);
    expect((await agent.post('/api/tables/accounts').send({ accountName: '  ' })).status).toBe(400);
  });

  it('allows several accounts with the same name', async () => {
    const agent = await loginOperator(app, a);
    expect((await agent.post('/api/tables/accounts').send({ accountName: 'Juan' })).status).toBe(201);
    expect((await agent.post('/api/tables/accounts').send({ accountName: 'Juan' })).status).toBe(201);
  });
});

describe('order detail', () => {
  it('returns a table order with items, table and prep status; 404 for others', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const res = await agent.get(`/api/tables/orders/${opened.body.data.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.table).toMatchObject({ id: table.id, name: 'Mesa 1' });
    expect(res.body.data.items[0].prepStatus).toBe('pending');
    expect((await agent.get('/api/tables/orders/999999')).status).toBe(404);
  });
});

describe('shift close', () => {
  it('open table orders have no shift, so they do not block closing a shift', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const shiftId = await openShiftFor(a);
    await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] });
    const res = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 0 });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('closed');
  });
});

describe('buildOrderItems snapshot', () => {
  it('freezes the product station on each item; items start pending', async () => {
    const kitchen = await prisma.product.create({
      data: { tenantId: a.tenantId, categoryId: a.categoryId, name: 'Hamburguesa', price: 8000, station: 'kitchen' },
    });
    const { data } = await prisma.$transaction((tx) =>
      buildOrderItems(tx, a.tenantId, [{ productId: a.productId, quantity: 1 }, { productId: kitchen.id, quantity: 1 }]),
    );
    expect(data.map((d) => d.station)).toEqual(['bar', 'kitchen']);
    expect(data.every((d) => d.prepStatus === 'pending')).toBe(true);
    expect(data.every((d) => d.sentAt instanceof Date)).toBe(true);
  });
});

describe('cash received is validated under the order lock', () => {
  it('refuses a cash charge whose total grew while it waited for the lock (400, order stays open)', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    await openShiftFor(a);
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a, 2)] });
    await agent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const orderId = opened.body.data.id as number;
    await assignRegisterToTableOrder(a.tenantId, orderId, a.cashRegisterId);

    // A concurrent "add items" holds the order row, then raises the total after the charge passed its pre-check.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const holder = prisma.$transaction(async (tx) => {
      await lockOrder(tx, a.tenantId, orderId);
      await gate;
      await tx.order.update({ where: { id: orderId }, data: { totalAmount: 5000 } });
    });
    await new Promise((r) => setTimeout(r, 200));
    const charging = chargeOpenOrder({
      tenantId: a.tenantId,
      orderId,
      paymentMethod: 'cash',
      cashReceived: 2000,
      channel: 'pos',
    }).then(
      () => null,
      (err: unknown) => err as { statusCode?: number },
    );
    await new Promise((r) => setTimeout(r, 300));
    release();
    await holder;

    const err = await charging;
    expect(err?.statusCode).toBe(400);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('open');
  });
});

describe('S2 opening with items needs orders.create', () => {
  async function loginWithPermissions(permissions: string[]) {
    const role = await prisma.role.create({
      data: { tenantId: a.tenantId, name: `Solo ${permissions.join('+') || 'nada'}`, permissions: { create: permissions.map((permission) => ({ permission })) } },
    });
    const profile = await createOperatorProfile(a.tenantId, role.id, 'Operador');
    return loginOperator(app, { ...a, profileId: profile.id });
  }

  it('a role with tables.open but without orders.create can open empty but not with items', async () => {
    const agent = await loginWithPermissions(['tables.open']);
    const t1 = await createTable(a.tenantId, 'Mesa 1');
    const t2 = await createTable(a.tenantId, 'Mesa 2');

    const denied = await agent.post(`/api/tables/${t1.id}/open`).send({ items: [item(a)] });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('PERMISSION_REQUIRED');
    expect(await prisma.order.count({ where: { tenantId: a.tenantId, tableId: t1.id } })).toBe(0);

    const deniedAccount = await agent.post('/api/tables/accounts').send({ accountName: 'Barra', items: [item(a)] });
    expect(deniedAccount.status).toBe(403);

    expect((await agent.post(`/api/tables/${t2.id}/open`).send({ items: [] })).status).toBe(201);
  });

  it('tables.open plus orders.create opens a table with items', async () => {
    const agent = await loginWithPermissions(['tables.open', 'orders.create']);
    const table = await createTable(a.tenantId, 'Mesa 1');
    expect((await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] })).status).toBe(201);
  });

  it('the base Mozo role can load products into a table', async () => {
    const profile = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Mozo Base');
    const agent = await loginOperator(app, { ...a, profileId: profile.id });
    const table = await createTable(a.tenantId, 'Mesa 1');
    expect((await agent.post(`/api/tables/${table.id}/open`).send({ items: [item(a)] })).status).toBe(201);
  });
});
