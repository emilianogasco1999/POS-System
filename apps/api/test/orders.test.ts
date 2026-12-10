import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, resetDatabase, type TenantFixture } from './helpers.js';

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

async function openShift(agent: Awaited<ReturnType<typeof loginOperator>>, fixture: TenantFixture) {
  const shift = await agent.post('/api/cash-shifts/open').send({ barId: fixture.barId, openingCash: 0 });
  return shift.body.data.id as number;
}

async function counterSale(agent: Awaited<ReturnType<typeof loginOperator>>, fixture: TenantFixture) {
  const cashShiftId = await openShift(agent, fixture);
  const res = await agent.post('/api/orders').send({
    barId: fixture.barId,
    cashShiftId,
    paymentMethod: 'cash',
    items: [{ productId: fixture.productId, quantity: 1 }],
  });
  return { res, cashShiftId };
}

describe('HU-0.4 order states', () => {
  it('a counter sale paid on the spot is stored as paid', async () => {
    const agent = await loginOperator(app, a);
    const { res } = await counterSale(agent, a);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('paid');
  });

  it('rejects adding an item to a paid order with 409', async () => {
    const agent = await loginOperator(app, a);
    const { res } = await counterSale(agent, a);
    const add = await agent
      .post(`/api/orders/${res.body.data.id}/items`)
      .send({ items: [{ productId: a.productId, quantity: 1 }] });
    expect(add.status).toBe(409);

    const items = await prisma.orderItem.count({ where: { orderId: res.body.data.id } });
    expect(items).toBe(1);
  });

  it('adds items to an open order and updates its total', async () => {
    const agent = await loginOperator(app, a);
    const cashShiftId = await openShift(agent, a);
    const order = await prisma.order.create({
      data: {
        tenantId: a.tenantId,
        barId: a.barId,
        cashShiftId,
        createdById: a.profileId,
        ticketNumber: 1,
        totalAmount: 0,
        status: 'open',
      },
    });

    const add = await agent
      .post(`/api/orders/${order.id}/items`)
      .send({ items: [{ productId: a.productId, quantity: 2 }] });
    expect(add.status).toBe(201);
    expect(add.body.data.status).toBe('open');
    expect(Number(add.body.data.totalAmount)).toBe(2000);
    expect(add.body.data.items).toHaveLength(1);
  });

  it('does not let a tenant add items to another tenant order', async () => {
    const agentB = await loginOperator(app, b);
    const shiftB = await openShift(agentB, b);
    const orderB = await prisma.order.create({
      data: {
        tenantId: b.tenantId,
        barId: b.barId,
        cashShiftId: shiftB,
        createdById: b.profileId,
        ticketNumber: 1,
        totalAmount: 0,
        status: 'open',
      },
    });

    const agentA = await loginOperator(app, a);
    const add = await agentA
      .post(`/api/orders/${orderB.id}/items`)
      .send({ items: [{ productId: a.productId, quantity: 1 }] });
    expect(add.status).toBe(404);
  });

  it('counts only paid cash sales when closing the shift', async () => {
    const agent = await loginOperator(app, a);
    const { cashShiftId } = await counterSale(agent, a);
    const close = await agent.post(`/api/cash-shifts/${cashShiftId}/close`).send({ declaredCash: 1000 });
    expect(close.status).toBe(200);
    expect(Number(close.body.data.expectedCash)).toBe(1000);
    expect(Number(close.body.data.cashDifference)).toBe(0);
  });
});
