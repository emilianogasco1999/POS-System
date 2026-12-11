import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTenant,
  loginOperator,
  loginTenant,
  resetDatabase,
  PIN,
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

let ticket = 100;
async function createWebOrder(tenant: TenantFixture, total = 2000) {
  return prisma.order.create({
    data: {
      tenantId: tenant.tenantId,
      ticketNumber: ++ticket,
      channel: 'web',
      status: 'pending',
      fulfillment: 'pickup',
      customerName: 'Ana',
      customerPhone: '1155550000',
      totalAmount: total,
      items: {
        create: [
          {
            tenantId: tenant.tenantId,
            productId: tenant.productId,
            productNameSnapshot: 'Cerveza',
            unitPrice: total / 2,
            quantity: 2,
            subtotal: total,
            note: 'sin hielo',
            station: 'bar',
          },
        ],
      },
    },
  });
}

async function openShift(tenant: TenantFixture, openingCash = 1000) {
  return prisma.cashShift.create({
    data: {
      tenantId: tenant.tenantId,
      cashRegisterId: tenant.cashRegisterId,
      openedById: tenant.profileId,
      openingCash,
      status: 'open',
    },
  });
}

describe('HU-2.3 incoming web orders', () => {
  it('lists only this tenant web orders pending/open, newest first', async () => {
    const o1 = await createWebOrder(a);
    const o2 = await createWebOrder(a);
    await createWebOrder(b);
    await prisma.order.create({
      data: { tenantId: a.tenantId, ticketNumber: 900, totalAmount: 1, status: 'paid', channel: 'web' },
    });
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/web-orders');
    expect(res.status).toBe(200);
    expect(res.body.data.map((o: { id: number }) => o.id)).toEqual([o2.id, o1.id]);
    expect(res.body.data[0].items).toHaveLength(1);
    expect(res.body.data[0].customerName).toBe('Ana');

    const onlyPending = await agent.get('/api/web-orders?status=open');
    expect(onlyPending.body.data).toHaveLength(0);
  });

  it('requires web_orders.view (403 PERMISSION_REQUIRED)', async () => {
    const waiter = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Barra');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: waiter.id, pin: PIN }).expect(200);
    const res = await agent.get('/api/web-orders');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PERMISSION_REQUIRED');
  });

  it('accept: pending -> open with register, shift and creator', async () => {
    const order = await createWebOrder(a);
    const shift = await openShift(a);
    const agent = await loginOperator(app, a);
    const res = await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId });
    expect(res.status).toBe(200);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('open');
    expect(row.cashRegisterId).toBe(a.cashRegisterId);
    expect(row.cashShiftId).toBe(shift.id);
    expect(row.createdById).toBe(a.profileId);
  });

  it('accept without an open shift -> 409; twice -> 409; other tenant -> 404', async () => {
    const order = await createWebOrder(a);
    const agent = await loginOperator(app, a);
    const noShift = await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId });
    expect(noShift.status).toBe(409);

    await openShift(a);
    await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId }).expect(200);
    const twice = await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId });
    expect(twice.status).toBe(409);

    const foreign = await createWebOrder(b);
    const res = await agent.post(`/api/web-orders/${foreign.id}/accept`).send({ cashRegisterId: a.cashRegisterId });
    expect(res.status).toBe(404);
  });

  it('accept requires web_orders.decide', async () => {
    const order = await createWebOrder(a);
    await openShift(a);
    const barra = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Barra');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: barra.id, pin: PIN }).expect(200);
    const res = await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId });
    expect(res.status).toBe(403);
  });

  it('reject: pending -> cancelled with cancelledAt/By; rejecting an open one -> 409', async () => {
    const order = await createWebOrder(a);
    const agent = await loginOperator(app, a);
    const res = await agent.post(`/api/web-orders/${order.id}/reject`).send({ reason: 'sin stock' });
    expect(res.status).toBe(200);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('cancelled');
    expect(row.cancelledAt).not.toBeNull();
    expect(row.cancelledById).toBe(a.profileId);
    expect(row.cancelReason).toBe('sin stock');

    await openShift(a);
    const open = await createWebOrder(a);
    await agent.post(`/api/web-orders/${open.id}/accept`).send({ cashRegisterId: a.cashRegisterId }).expect(200);
    const again = await agent.post(`/api/web-orders/${open.id}/reject`).send({});
    expect(again.status).toBe(409);

    const foreign = await createWebOrder(b);
    expect((await agent.post(`/api/web-orders/${foreign.id}/reject`).send({})).status).toBe(404);
  });

  it('charge: open -> paid and counted in shift expected cash; shortfall -> 400', async () => {
    const shift = await openShift(a, 1000);
    const order = await createWebOrder(a, 2000);
    const agent = await loginOperator(app, a);
    await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId }).expect(200);

    const short = await agent.post(`/api/web-orders/${order.id}/charge`).send({ paymentMethod: 'cash', cashReceived: 1500 });
    expect(short.status).toBe(400);

    const res = await agent.post(`/api/web-orders/${order.id}/charge`).send({ paymentMethod: 'cash', cashReceived: 2500 });
    expect(res.status).toBe(200);
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('paid');
    expect(row.paymentMethod).toBe('cash');

    const summary = await agent.get(`/api/cash-shifts/${shift.id}/summary`);
    expect(summary.body.data.cashSales).toBe(2000);
    expect(summary.body.data.expectedCash).toBe(3000);

    const again = await agent.post(`/api/web-orders/${order.id}/charge`).send({ paymentMethod: 'cash' });
    expect(again.status).toBe(409);
  });

  it('charge with a closed shift -> 409', async () => {
    const shift = await openShift(a);
    const order = await createWebOrder(a);
    const agent = await loginOperator(app, a);
    await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId }).expect(200);
    await prisma.cashShift.update({ where: { id: shift.id }, data: { status: 'closed', closedAt: new Date() } });
    const res = await agent.post(`/api/web-orders/${order.id}/charge`).send({ paymentMethod: 'card' });
    expect(res.status).toBe(409);
  });

  it('closing a shift with an accepted web order -> 409 OPEN_ORDERS', async () => {
    const shift = await openShift(a);
    const order = await createWebOrder(a);
    const agent = await loginOperator(app, a);
    await agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId }).expect(200);
    const res = await agent.post(`/api/cash-shifts/${shift.id}/close`).send({ declaredCash: 1000 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('OPEN_ORDERS');
  });

  it('accept and close of the same shift never leave an open order on a closed shift', async () => {
    const agent = await loginOperator(app, a);
    for (let i = 0; i < 8; i++) {
      const shift = await openShift(a);
      const order = await createWebOrder(a);
      const [acceptRes, closeRes] = await Promise.all([
        agent.post(`/api/web-orders/${order.id}/accept`).send({ cashRegisterId: a.cashRegisterId }),
        agent.post(`/api/cash-shifts/${shift.id}/close`).send({ declaredCash: 1000 }),
      ]);
      expect([200, 409]).toContain(acceptRes.status);
      expect([200, 409]).toContain(closeRes.status);
      // Exactly one of them wins.
      expect(acceptRes.status === 200 && closeRes.status === 200).toBe(false);

      const bad = await prisma.order.count({
        where: { tenantId: a.tenantId, status: 'open', cashShift: { status: 'closed' } },
      });
      expect(bad).toBe(0);

      // Cleanup for the next round.
      await prisma.order.updateMany({ where: { id: order.id }, data: { status: 'cancelled' } });
      await prisma.cashShift.updateMany({ where: { id: shift.id }, data: { status: 'closed', closedAt: new Date() } });
    }
  });
});
