import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTenant,
  loginOperator,
  loginTenant,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';

const app = createApp();
let a: TenantFixture;
let b: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
});

afterAll(async () => {
  await prisma.$disconnect();
});

type Agent = Awaited<ReturnType<typeof loginOperator>>;

async function openShift(agent: Agent, f: TenantFixture = a) {
  const res = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: f.cashRegisterId, openingCash: 1000 });
  expect(res.status).toBe(201);
  return res.body.data.id as number;
}

async function sell(agent: Agent, shiftId: number, paymentMethod: string, quantity: number, f: TenantFixture = a) {
  const res = await agent.post('/api/orders').send({
    cashRegisterId: f.cashRegisterId,
    cashShiftId: shiftId,
    paymentMethod,
    items: [{ productId: f.productId, quantity }],
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: number; totalAmount: string };
}

async function loginWithPermissions(permissions: string[]) {
  const role = await prisma.role.create({
    data: {
      tenantId: a.tenantId,
      name: `Rol ${permissions.join('+')}`,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  const profile = await createOperatorProfile(a.tenantId, role.id, 'Operador');
  return loginOperator(app, { ...a, profileId: profile.id });
}

async function closeShift(agent: Agent, shiftId: number) {
  const res = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 0 });
  expect(res.status).toBe(200);
}

describe('S1 the shift list can include open shifts, with their sales totals', () => {
  it('status=all lists the open shift (En curso) and closed ones, each with its sales count and total', async () => {
    const agent = await loginOperator(app, a);
    const first = await openShift(agent);
    await sell(agent, first, 'cash', 2);
    await sell(agent, first, 'card', 1);
    await closeShift(agent, first);
    const second = await openShift(agent);
    await sell(agent, second, 'transfer', 3);

    const res = await agent.get('/api/cash-shifts?status=all');
    expect(res.status).toBe(200);
    const rows = res.body.data as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.id)).toEqual([second, first]);
    expect(rows[0]).toMatchObject({ status: 'open', closedAt: null, closedBy: null, ordersCount: 1, salesTotal: 3000 });
    expect(rows[1]).toMatchObject({ status: 'closed', ordersCount: 2, salesTotal: 3000 });
  });

  it('the default and status=closed still return only closed shifts', async () => {
    const agent = await loginOperator(app, a);
    const first = await openShift(agent);
    await closeShift(agent, first);
    await openShift(agent);
    for (const url of ['/api/cash-shifts', '/api/cash-shifts?status=closed']) {
      const res = await agent.get(url);
      expect(res.status).toBe(200);
      expect(res.body.data.map((r: { id: number }) => r.id)).toEqual([first]);
    }
  });

  it('blind counting: without cash.view_expected an open shift shows no total', async () => {
    const admin = await loginOperator(app, a);
    const shift = await openShift(admin);
    await sell(admin, shift, 'cash', 2);
    const blind = await loginWithPermissions(['cash.close']);
    const res = await blind.get('/api/cash-shifts?status=all');
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ id: shift, status: 'open', salesTotal: null });
  });
});

describe('S2 the sales of one shift', () => {
  it('lists every order of the shift with items, amount, method and status, and none from other shifts', async () => {
    const agent = await loginOperator(app, a);
    const first = await openShift(agent);
    const kept = await sell(agent, first, 'card', 2);
    const voided = await sell(agent, first, 'cash', 1);
    expect((await agent.post(`/api/orders/${voided.id}/void`).send({ reason: 'error' })).status).toBe(200);
    await closeShift(agent, first);
    const second = await openShift(agent);
    await sell(agent, second, 'cash', 1);

    const res = await agent.get(`/api/cash-shifts/${first}/orders`);
    expect(res.status).toBe(200);
    expect(res.body.data.cashHidden).toBe(false);
    expect(res.body.data.truncated).toBe(false);
    const orders = res.body.data.orders as Array<Record<string, any>>;
    expect(orders.map((o) => o.id).sort()).toEqual([kept.id, voided.id].sort());
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]));
    expect(byId[kept.id]).toMatchObject({ status: 'paid', paymentMethod: 'card', totalAmount: 2000 });
    expect(byId[kept.id].items[0]).toMatchObject({ quantity: 2 });
    expect(typeof byId[kept.id].items[0].productName).toBe('string');
    expect(byId[voided.id].status).toBe('cancelled');
  });

  it('flags a truncated list: more than 500 orders return the newest 500 and truncated=true', async () => {
    const agent = await loginOperator(app, a);
    const shift = await openShift(agent);
    await prisma.order.createMany({
      data: Array.from({ length: 501 }, (_, index) => ({
        tenantId: a.tenantId,
        cashRegisterId: a.cashRegisterId,
        cashShiftId: shift,
        createdById: a.profileId,
        ticketNumber: 9000 + index,
        paymentMethod: 'card' as const,
        totalAmount: 100,
        status: 'paid' as const,
      })),
    });
    const res = await agent.get(`/api/cash-shifts/${shift}/orders`);
    expect(res.status).toBe(200);
    expect(res.body.data.orders).toHaveLength(500);
    expect(res.body.data.truncated).toBe(true);
  });

  it('blind counting: an open shift hides its cash orders from someone without cash.view_expected', async () => {
    const admin = await loginOperator(app, a);
    const shift = await openShift(admin);
    await sell(admin, shift, 'cash', 1);
    const card = await sell(admin, shift, 'card', 1);
    const blind = await loginWithPermissions(['cash.close']);

    const res = await blind.get(`/api/cash-shifts/${shift}/orders`);
    expect(res.status).toBe(200);
    expect(res.body.data.cashHidden).toBe(true);
    expect(res.body.data.orders.map((o: { id: number }) => o.id)).toEqual([card.id]);

    const full = await admin.get(`/api/cash-shifts/${shift}/orders`);
    expect(full.body.data.orders).toHaveLength(2);
    expect(full.body.data.cashHidden).toBe(false);
  });

  it('needs cash.view_expected or cash.close, and never reaches another tenant', async () => {
    const adminB = await loginOperator(app, b);
    const shiftB = await openShift(adminB, b);
    const admin = await loginOperator(app, a);
    expect((await admin.get(`/api/cash-shifts/${shiftB}/orders`)).status).toBe(404);

    const waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Mozo Turno', '2468');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: waiter.id, pin: '2468' });
    expect((await agent.get(`/api/cash-shifts/${shiftB}/orders`)).status).toBe(403);
  });
});

describe('S3 each sale of a shift says where it was made', () => {
  it('returns the origin per order and the totals per origin of the paid ones', async () => {
    const agent = await loginOperator(app, a);
    const shift = await openShift(agent);
    const table = await prisma.table.create({ data: { tenantId: a.tenantId, name: 'Mesa 4', area: 'Salón' } });
    const make = (data: Record<string, unknown>) => ({
      tenantId: a.tenantId,
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift,
      createdById: a.profileId,
      paymentMethod: 'card' as const,
      status: 'paid' as const,
      ...data,
    });
    await prisma.order.createMany({
      data: [
        make({ ticketNumber: 7001, totalAmount: 1000, tableId: table.id }),
        make({ ticketNumber: 7002, totalAmount: 500, tableId: table.id }),
        make({ ticketNumber: 7003, totalAmount: 300, accountName: 'Barra - Juan' }),
        make({ ticketNumber: 7004, totalAmount: 200 }),
        make({ ticketNumber: 7005, totalAmount: 700, channel: 'web', fulfillment: 'delivery' }),
        make({ ticketNumber: 7006, totalAmount: 400, channel: 'web', fulfillment: 'pickup' }),
        make({ ticketNumber: 7007, totalAmount: 900, tableId: table.id, status: 'cancelled' }),
      ],
    });

    const res = await agent.get(`/api/cash-shifts/${shift}/orders`);
    expect(res.status).toBe(200);
    const byTicket = Object.fromEntries(res.body.data.orders.map((o: any) => [o.ticketNumber, o]));
    expect(byTicket[7001]).toMatchObject({ origin: 'table', tableName: 'Mesa 4', tableArea: 'Salón' });
    expect(byTicket[7003]).toMatchObject({ origin: 'account', accountName: 'Barra - Juan' });
    expect(byTicket[7004].origin).toBe('counter');
    expect(byTicket[7005].origin).toBe('delivery');
    expect(byTicket[7006].origin).toBe('pickup');
    expect(byTicket[7007].origin).toBe('table');

    // Totals count paid sales only (the cancelled one is excluded) and cover the whole shift.
    expect(res.body.data.byOrigin).toEqual([
      { origin: 'table', ordersCount: 2, total: 1500 },
      { origin: 'account', ordersCount: 1, total: 300 },
      { origin: 'counter', ordersCount: 1, total: 200 },
      { origin: 'pickup', ordersCount: 1, total: 400 },
      { origin: 'delivery', ordersCount: 1, total: 700 },
    ]);
  });
});
