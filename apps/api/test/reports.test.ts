import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { businessDayOf } from '../src/domain/business-day.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTenant,
  loginOperator,
  loginTenant,
  openShiftFor,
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

describe('HU-1.7 daily sales report', () => {
  it('computes daily totals by payment method and top products while excluding voided orders and enforcing permissions', async () => {
    const adminAgent = await loginOperator(app, a);
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Cajero Rep', '2468');

    // Cajero does not have reports.daily
    const cashierAgent = await loginTenant(app, a.email);
    await cashierAgent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2468' });
    const denied = await cashierAgent.get('/api/reports/daily');
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('PERMISSION_REQUIRED');

    const burger = await adminAgent.post('/api/products').send({
      name: 'Burger',
      price: 2500,
      categoryId: a.categoryId,
      station: 'kitchen',
    });
    const burgerId = burger.body.data.id as number;

    const shift = await adminAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    const cashShiftId = shift.body.data.id as number;

    // Sale 1: cash 2000
    await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 2 }],
    });

    // Sale 2: qr 2500
    await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId,
      paymentMethod: 'qr',
      items: [{ productId: burgerId, quantity: 1 }],
    });

    // Sale 3: cash 3000 -> voided (must be excluded)
    const toVoid = await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 3 }],
    });
    await adminAgent.post(`/api/orders/${toVoid.body.data.id}/void`).send({});

    // Other tenant sale (must be isolated)
    const bAgent = await loginOperator(app, b);
    const bShift = await bAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: b.cashRegisterId, openingCash: 0 });
    await bAgent.post('/api/orders').send({
      cashRegisterId: b.cashRegisterId,
      cashShiftId: bShift.body.data.id,
      paymentMethod: 'card',
      items: [{ productId: b.productId, quantity: 10 }],
    });

    const today = businessDayOf(new Date());
    const report = await adminAgent.get(`/api/reports/daily?date=${today}`);
    expect(report.status).toBe(200);
    expect(report.body.data).toMatchObject({
      date: today,
      totalSales: 4500,
      ordersCount: 2,
      averageTicket: 2250,
      byPaymentMethod: {
        cash: 2000,
        transfer: 0,
        card: 0,
        qr: 2500,
      },
    });
    expect(report.body.data.topProducts).toEqual([
      { productId: a.productId, productName: 'Cerveza a', quantity: 2, revenue: 2000 },
      { productId: burgerId, productName: 'Burger', quantity: 1, revenue: 2500 },
    ]);
  });

  it('rejects malformed or non-existent calendar dates with 400', async () => {
    const adminAgent = await loginOperator(app, a);
    const badFormat = await adminAgent.get('/api/reports/daily?date=10-12-2026');
    expect(badFormat.status).toBe(400);

    const badCalendar = await adminAgent.get('/api/reports/daily?date=2026-02-31');
    expect(badCalendar.status).toBe(400);
  });
});


describe('S3 daily report by sale origin', () => {
  it('splits the day by origin: table, tab, counter, pickup and delivery', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const table = await prisma.table.create({ data: { tenantId: a.tenantId, name: 'Mesa 1', area: 'Salón' } });
    const make = (ticketNumber: number, totalAmount: number, data: Record<string, unknown> = {}) => ({
      tenantId: a.tenantId,
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      createdById: a.profileId,
      paymentMethod: 'card' as const,
      status: 'paid' as const,
      ticketNumber,
      totalAmount,
      ...data,
    });
    await prisma.order.createMany({
      data: [
        make(8001, 1000, { tableId: table.id }),
        make(8002, 500, { accountName: 'Barra - Juan' }),
        make(8003, 200),
        make(8004, 400, { channel: 'web', fulfillment: 'pickup' }),
        make(8005, 700, { channel: 'web', fulfillment: 'delivery' }),
      ],
    });

    const res = await agent.get('/api/reports/daily');
    expect(res.status).toBe(200);
    expect(res.body.data.byOrigin).toEqual({
      table: { ordersCount: 1, total: 1000 },
      account: { ordersCount: 1, total: 500 },
      counter: { ordersCount: 1, total: 200 },
      pickup: { ordersCount: 1, total: 400 },
      delivery: { ordersCount: 1, total: 700 },
      web: { ordersCount: 0, total: 0 },
    });
    expect(res.body.data.totalSales).toBe(2800);
  });
});

describe('S2 report by business day (06:00 to 06:00, Argentina time)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function paidSale(ticketNumber: number, createdAt: string, totalAmount: number) {
    const cashShiftId = await openShiftFor(a);
    await prisma.order.create({
      data: {
        tenantId: a.tenantId,
        cashRegisterId: a.cashRegisterId,
        cashShiftId,
        createdById: a.profileId,
        ticketNumber,
        paymentMethod: 'cash',
        totalAmount,
        status: 'paid',
        createdAt: new Date(createdAt),
        items: {
          create: [
            {
              tenantId: a.tenantId,
              productId: a.productId,
              productNameSnapshot: 'Cerveza a',
              unitPrice: totalAmount,
              quantity: 1,
              subtotal: totalAmount,
              station: 'bar',
            },
          ],
        },
      },
    });
  }

  it('counts a sale at 01:30 ART Saturday in Friday and one at 06:30 ART Saturday in Saturday', async () => {
    const agent = await loginOperator(app, a);
    await paidSale(1, '2026-12-12T04:30:00Z', 1000); // Sat 01:30 ART
    await paidSale(2, '2026-12-12T09:30:00Z', 2500); // Sat 06:30 ART

    const friday = await agent.get('/api/reports/daily?date=2026-12-11');
    expect(friday.body.data).toMatchObject({ date: '2026-12-11', totalSales: 1000, ordersCount: 1 });

    const saturday = await agent.get('/api/reports/daily?date=2026-12-12');
    expect(saturday.body.data).toMatchObject({ date: '2026-12-12', totalSales: 2500, ordersCount: 1 });
  });

  it('defaults to the previous calendar date at 03:00 ART and to the same date at 07:00 ART', async () => {
    const agent = await loginOperator(app, a);

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T06:00:00Z') }); // Sat 03:00 ART
    const night = await agent.get('/api/reports/daily');
    expect(night.body.data.date).toBe('2026-12-11');

    vi.setSystemTime(new Date('2026-12-12T10:00:00Z')); // Sat 07:00 ART
    const morning = await agent.get('/api/reports/daily');
    expect(morning.body.data.date).toBe('2026-12-12');
  });

  it('keeps the split-parts rule: parts by paidAt in the day, the order counted once on its last part day', async () => {
    const agent = await loginOperator(app, a);
    const cashShiftId = await openShiftFor(a);
    const order = await prisma.order.create({
      data: {
        tenantId: a.tenantId,
        cashRegisterId: a.cashRegisterId,
        cashShiftId,
        createdById: a.profileId,
        ticketNumber: 1,
        paymentMethod: 'card',
        totalAmount: 3000,
        status: 'paid',
        createdAt: new Date('2026-12-12T02:00:00Z'),
        items: {
          create: [
            {
              tenantId: a.tenantId,
              productId: a.productId,
              productNameSnapshot: 'Cerveza a',
              unitPrice: 3000,
              quantity: 1,
              subtotal: 3000,
              station: 'bar',
            },
          ],
        },
        splits: {
          create: [
            { tenantId: a.tenantId, partNumber: 1, amount: 1500, status: 'paid', paymentMethod: 'cash', paidAt: new Date('2026-12-12T04:50:00Z'), cashShiftId }, // Fri (01:50 ART)
            { tenantId: a.tenantId, partNumber: 2, amount: 1500, status: 'paid', paymentMethod: 'card', paidAt: new Date('2026-12-12T09:20:00Z'), cashShiftId }, // Sat (06:20 ART)
          ],
        },
      },
    });
    expect(order.id).toBeGreaterThan(0);

    const friday = await agent.get('/api/reports/daily?date=2026-12-11');
    expect(friday.body.data).toMatchObject({ totalSales: 1500, ordersCount: 0, byPaymentMethod: { cash: 1500, card: 0 } });
    const saturday = await agent.get('/api/reports/daily?date=2026-12-12');
    expect(saturday.body.data).toMatchObject({ totalSales: 1500, ordersCount: 1, byPaymentMethod: { cash: 0, card: 1500 } });
  });
});
