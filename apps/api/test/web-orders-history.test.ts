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

let ticket = 500;
type Seed = {
  status: 'pending' | 'open' | 'paid' | 'cancelled';
  fulfillment?: 'pickup' | 'delivery';
  withShift?: boolean;
  createdAt?: Date;
  channel?: 'web' | 'pos';
};

async function seed(tenant: TenantFixture, opts: Seed) {
  const shift = opts.withShift
    ? await prisma.cashShift.create({
        data: {
          tenantId: tenant.tenantId, shiftNumber: await nextShiftNumber(prisma, tenant.tenantId),
          cashRegisterId: tenant.cashRegisterId,
          openedById: tenant.profileId,
          openingCash: 0,
          status: 'open',
        },
      })
    : null;
  return prisma.order.create({
    data: {
      tenantId: tenant.tenantId,
      ticketNumber: ++ticket,
      channel: opts.channel ?? 'web',
      status: opts.status,
      fulfillment: opts.fulfillment ?? 'pickup',
      customerName: 'Ana',
      totalAmount: 1000,
      cashShiftId: shift?.id ?? null,
      cashRegisterId: shift ? tenant.cashRegisterId : null,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    },
  });
}

describe('web orders history', () => {
  it('lists every web order of the tenant with a derived webStatus, newest first', async () => {
    const pending = await seed(a, { status: 'pending' });
    const accepted = await seed(a, { status: 'open', withShift: true, fulfillment: 'delivery' });
    const paid = await seed(a, { status: 'paid', withShift: true });
    const rejected = await seed(a, { status: 'cancelled' });
    const voided = await seed(a, { status: 'cancelled', withShift: true });
    await seed(a, { status: 'paid', channel: 'pos', withShift: true });
    await seed(b, { status: 'pending' });

    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/web-orders/history');

    expect(res.status).toBe(200);
    expect(res.body.data.map((o: { id: number }) => o.id)).toEqual([
      voided.id,
      rejected.id,
      paid.id,
      accepted.id,
      pending.id,
    ]);
    expect(res.body.data.map((o: { webStatus: string }) => o.webStatus)).toEqual([
      'voided',
      'rejected',
      'paid',
      'accepted',
      'pending',
    ]);
    expect(res.body.data[0].items).toBeDefined();
    expect(res.body.meta).toEqual({ total: 5, page: 1, pageSize: 20 });
  });

  it('filters by fulfillment and by state', async () => {
    await seed(a, { status: 'pending', fulfillment: 'pickup' });
    const delivery = await seed(a, { status: 'open', withShift: true, fulfillment: 'delivery' });
    await seed(a, { status: 'cancelled' });
    const agent = await loginOperator(app, a);

    const byType = await agent.get('/api/web-orders/history?fulfillment=delivery');
    expect(byType.body.data.map((o: { id: number }) => o.id)).toEqual([delivery.id]);

    const byState = await agent.get('/api/web-orders/history?status=rejected');
    expect(byState.body.data).toHaveLength(1);
    expect(byState.body.data[0].webStatus).toBe('rejected');

    const both = await agent.get('/api/web-orders/history?fulfillment=pickup&status=accepted');
    expect(both.body.data).toHaveLength(0);
  });

  it('filters by business day (06:00 to 06:00) and paginates', async () => {
    // 2026-03-10 03:00 in Buenos Aires (06:00 UTC) still belongs to the business day of 2026-03-09.
    const lateNight = await seed(a, { status: 'paid', withShift: true, createdAt: new Date('2026-03-10T06:00:00Z') });
    const nextDay = await seed(a, { status: 'paid', withShift: true, createdAt: new Date('2026-03-10T16:00:00Z') });
    const agent = await loginOperator(app, a);

    const day9 = await agent.get('/api/web-orders/history?from=2026-03-09&to=2026-03-09');
    expect(day9.body.data.map((o: { id: number }) => o.id)).toEqual([lateNight.id]);

    const day10 = await agent.get('/api/web-orders/history?from=2026-03-10&to=2026-03-10');
    expect(day10.body.data.map((o: { id: number }) => o.id)).toEqual([nextDay.id]);

    const page2 = await agent.get('/api/web-orders/history?pageSize=1&page=2');
    expect(page2.body.data.map((o: { id: number }) => o.id)).toEqual([lateNight.id]);
    expect(page2.body.meta).toEqual({ total: 2, page: 2, pageSize: 1 });
  });

  it('rejects invalid filters and requires web_orders.view', async () => {
    const agent = await loginOperator(app, a);
    expect((await agent.get('/api/web-orders/history?status=nope')).status).toBe(400);
    expect((await agent.get('/api/web-orders/history?from=10-03-2026')).status).toBe(400);

    const barista = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Barra');
    const other = await loginTenant(app, a.email);
    await other.post('/api/profiles/pin-login').send({ profileId: barista.id, pin: PIN }).expect(200);
    const denied = await other.get('/api/web-orders/history');
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('PERMISSION_REQUIRED');
  });
});
