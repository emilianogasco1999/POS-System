import { nextShiftNumber } from '../src/application/cash-shift-number.js';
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

async function closedShift(
  f: TenantFixture,
  data: { closedAt: Date; cashRegisterId?: number; expected: number; declared: number; opening?: number },
) {
  return prisma.cashShift.create({
    data: {
      tenantId: f.tenantId, shiftNumber: await nextShiftNumber(prisma, f.tenantId),
      cashRegisterId: data.cashRegisterId ?? f.cashRegisterId,
      openedById: f.profileId,
      closedById: f.profileId,
      openingCash: data.opening ?? 1000,
      expectedCash: data.expected,
      declaredCash: data.declared,
      cashDifference: data.declared - data.expected,
      status: 'closed',
      openedAt: new Date(data.closedAt.getTime() - 8 * 3_600_000),
      closedAt: data.closedAt,
    },
  });
}

describe('closed cash shifts history', () => {
  it('lists closed shifts with the stored values, newest first, without open shifts', async () => {
    const older = await closedShift(a, { closedAt: new Date('2026-12-01T20:00:00Z'), expected: 5000, declared: 4800 });
    const newer = await closedShift(a, { closedAt: new Date('2026-12-05T20:00:00Z'), expected: 7000, declared: 7200 });
    await prisma.cashShift.create({
      data: { tenantId: a.tenantId, shiftNumber: await nextShiftNumber(prisma, a.tenantId), cashRegisterId: a.cashRegisterId, openedById: a.profileId, openingCash: 0 },
    });

    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/cash-shifts?status=closed');
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { id: number }) => r.id)).toEqual([newer.id, older.id]);
    expect(res.body.data[0]).toMatchObject({
      id: newer.id,
      cashRegisterName: 'Caja a',
      openedBy: { id: a.profileId, name: 'Cajero a' },
      closedBy: { id: a.profileId, name: 'Cajero a' },
      openingCash: 1000,
      expected: 7000,
      declared: 7200,
      difference: 200,
    });
    expect(res.body.data[0].openedAt).toBeTruthy();
    expect(res.body.data[0].closedAt).toBeTruthy();
    expect(res.body.data[1]).toMatchObject({ expected: 5000, declared: 4800, difference: -200 });
  });

  it('filters by business-day range and by cash register', async () => {
    const second = await prisma.cashRegister.create({ data: { tenantId: a.tenantId, name: 'Caja 2' } });
    const d1 = await closedShift(a, { closedAt: new Date('2026-12-01T20:00:00Z'), expected: 1, declared: 1 });
    const d3 = await closedShift(a, { closedAt: new Date('2026-12-03T20:00:00Z'), expected: 1, declared: 1 });
    const d3b = await closedShift(a, {
      closedAt: new Date('2026-12-03T21:00:00Z'),
      cashRegisterId: second.id,
      expected: 1,
      declared: 1,
    });
    const d5 = await closedShift(a, { closedAt: new Date('2026-12-05T20:00:00Z'), expected: 1, declared: 1 });

    const agent = await loginOperator(app, a);
    const ids = (r: { body: { data: Array<{ id: number }> } }) => r.body.data.map((s) => s.id).sort();

    const range = await agent.get('/api/cash-shifts?status=closed&from=2026-12-02&to=2026-12-04');
    expect(ids(range)).toEqual([d3.id, d3b.id].sort());

    const single = await agent.get('/api/cash-shifts?status=closed&from=2026-12-05&to=2026-12-05');
    expect(ids(single)).toEqual([d5.id]);

    const byRegister = await agent.get(`/api/cash-shifts?status=closed&cashRegisterId=${second.id}`);
    expect(ids(byRegister)).toEqual([d3b.id]);

    const all = await agent.get('/api/cash-shifts?status=closed');
    expect(ids(all)).toEqual([d1.id, d3.id, d3b.id, d5.id].sort());

    const bad = await agent.get('/api/cash-shifts?status=closed&from=hoy');
    expect(bad.status).toBe(400);
  });

  it('never returns shifts of another tenant', async () => {
    await closedShift(a, { closedAt: new Date('2026-12-01T20:00:00Z'), expected: 1, declared: 1 });
    const other = await closedShift(b, { closedAt: new Date('2026-12-01T20:00:00Z'), expected: 1, declared: 1 });

    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/cash-shifts?status=closed');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data.map((r: { id: number }) => r.id)).not.toContain(other.id);

    const detail = await agent.get(`/api/cash-shifts/${other.id}/summary`);
    expect(detail.status).toBe(404);
  });

  it('answers 403 without cash.view_expected or cash.close', async () => {
    const waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Mozo Turno', '2468');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: waiter.id, pin: '2468' });
    const res = await agent.get('/api/cash-shifts?status=closed');
    expect(res.status).toBe(403);
  });

  it('detail of a closed shift: stored arqueo, sales by method, movements and count', async () => {
    const agent = await loginOperator(app, a);
    const open = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 20000 });
    const shiftId = open.body.data.id as number;
    const sale = (paymentMethod: string, quantity: number) =>
      agent.post('/api/orders').send({
        cashRegisterId: a.cashRegisterId,
        cashShiftId: shiftId,
        paymentMethod,
        items: [{ productId: a.productId, quantity }],
      });
    expect((await sale('cash', 2)).status).toBe(201);
    expect((await sale('card', 1)).status).toBe(201);
    await agent
      .post(`/api/cash-shifts/${shiftId}/movements`)
      .send({ type: 'out', amount: 500, reason: 'Hielo' });
    const closeRes = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 21000 });
    expect(closeRes.status).toBe(200);

    const detail = await agent.get(`/api/cash-shifts/${shiftId}/summary`);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      status: 'closed',
      openingCash: 20000,
      cashSales: 2000,
      movementsIn: 0,
      movementsOut: 500,
      expectedCash: 21500,
      declaredCash: 21000,
      cashDifference: -500,
      ordersCount: 2,
      salesByMethod: { cash: 2000, card: 1000 },
      openedBy: { id: a.profileId },
      closedBy: { id: a.profileId },
    });
    expect(detail.body.data.movements).toHaveLength(1);
    expect(detail.body.data.movements[0]).toMatchObject({ type: 'out', amount: 500, reason: 'Hielo' });
  });
  it('summary of an OPEN shift (close preview) already breaks sales down by every method', async () => {
    const agent = await loginOperator(app, a);
    const open = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 1000 });
    const shiftId = open.body.data.id as number;
    const sale = (paymentMethod: string, quantity: number) =>
      agent.post('/api/orders').send({
        cashRegisterId: a.cashRegisterId,
        cashShiftId: shiftId,
        paymentMethod,
        items: [{ productId: a.productId, quantity }],
      });
    expect((await sale('cash', 1)).status).toBe(201);
    expect((await sale('card', 1)).status).toBe(201);
    expect((await sale('transfer', 2)).status).toBe(201);
    expect((await sale('qr', 1)).status).toBe(201);

    const res = await agent.get(`/api/cash-shifts/${shiftId}/summary`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'open',
      blindCount: false,
      cashSales: 1000,
      expectedCash: 2000,
      ordersCount: 4,
      salesByMethod: { cash: 1000, card: 1000, transfer: 2000, qr: 1000 },
    });
  });
});
