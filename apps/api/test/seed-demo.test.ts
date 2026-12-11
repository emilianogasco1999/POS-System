import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../prisma/seed-demo.js';
import { businessDayOf, businessDayRange } from '../src/domain/business-day.js';
import { computeExpectedCash } from '../src/domain/cash-shift.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, resetDatabase, type TenantFixture } from './helpers.js';

// Friday 11/12/2026, 21:40 ART: the current business day is in progress.
const NOW = new Date('2026-12-12T00:40:00Z');

let other: TenantFixture;
let tenantId: number;
let standardId: number;

async function counts(id: number) {
  const [orders, items, splits, payments, shifts, movements, products, tables] = await Promise.all([
    prisma.order.count({ where: { tenantId: id } }),
    prisma.orderItem.count({ where: { tenantId: id } }),
    prisma.orderSplit.count({ where: { tenantId: id } }),
    prisma.payment.count({ where: { tenantId: id } }),
    prisma.cashShift.count({ where: { tenantId: id } }),
    prisma.cashMovement.count({ where: { tenantId: id } }),
    prisma.product.count({ where: { tenantId: id } }),
    prisma.table.count({ where: { tenantId: id } }),
  ]);
  return { orders, items, splits, payments, shifts, movements, products, tables };
}

beforeAll(async () => {
  await resetDatabase();
  other = await createTenant('otro');
  await seedDemo(prisma, { now: NOW, bcryptRounds: 4 }).then((r) => {
    tenantId = r.tenantId;
    standardId = r.standard.tenantId;
  });
}, 120_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seed-demo (S1)', () => {
  it('sets up the demo business, catalog, team, registers and tables', async () => {
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(tenant).toMatchObject({ email: 'demo@tano.local', slug: 'bar-demo', plan: 'premium', whatsappNumber: '5493810000000' });

    const categories = await prisma.category.count({ where: { tenantId } });
    const products = await prisma.product.findMany({ where: { tenantId } });
    expect(categories).toBeGreaterThanOrEqual(6);
    expect(products.length).toBeGreaterThanOrEqual(30);
    expect(products.filter((p) => !p.isAvailable).length).toBeGreaterThanOrEqual(1);
    expect(new Set(products.map((p) => p.station))).toEqual(new Set(['bar', 'kitchen']));

    const profiles = await prisma.profile.findMany({ where: { tenantId }, include: { role: true } });
    expect(profiles.map((p) => `${p.name}:${p.role.name}`).sort()).toEqual(
      ['Lucía:Administrador', 'Martín:Encargado', 'Sofi:Cajero', 'Nico:Mozo', 'Juli:Barra', 'Rami:Cocina'].sort(),
    );
    expect(await prisma.cashRegister.count({ where: { tenantId } })).toBe(2);
    const tables = await prisma.table.findMany({ where: { tenantId } });
    expect(tables).toHaveLength(12);
    expect(new Set(tables.map((t) => t.area))).toEqual(new Set(['Salón', 'Terraza']));
  });

  it('numbers tickets uniquely and increasing in creation order, and keeps totals equal to the items', async () => {
    const orders = await prisma.order.findMany({
      where: { tenantId },
      orderBy: { ticketNumber: 'asc' },
      include: { items: true },
    });
    expect(orders.length).toBeGreaterThan(600);
    orders.forEach((order, i) => {
      expect(order.ticketNumber).toBe(i + 1);
      if (i > 0) expect(order.createdAt.getTime()).toBeGreaterThanOrEqual(orders[i - 1]!.createdAt.getTime());
      const sum = order.items.reduce((acc, item) => acc + Number(item.subtotal), 0);
      expect(Number(order.totalAmount)).toBe(sum);
      for (const item of order.items) {
        expect(Number(item.subtotal)).toBe(Number(item.unitPrice) * item.quantity);
        expect(item.productNameSnapshot.length).toBeGreaterThan(0);
      }
    });
  });

  it('gives every paid order a register, a shift and a creator, and voids their supervisor and reason', async () => {
    const paid = await prisma.order.findMany({ where: { tenantId, status: 'paid' } });
    expect(paid.length).toBeGreaterThan(0);
    for (const order of paid) {
      expect(order.cashRegisterId).not.toBeNull();
      expect(order.cashShiftId).not.toBeNull();
      expect(order.createdById).not.toBeNull();
    }
    const voided = await prisma.order.findMany({ where: { tenantId, status: 'cancelled', channel: 'pos' } });
    expect(voided.length).toBeGreaterThan(0);
    for (const order of voided) {
      expect(order.cancelledAt).not.toBeNull();
      expect(order.cancelledById).not.toBeNull();
      expect(order.authorizedById).not.toBeNull();
      expect(order.cancelReason).toBeTruthy();
    }
  });

  it('splits add up to the order total and cash differences follow the expected-cash formula', async () => {
    const split = await prisma.order.findMany({ where: { tenantId, splits: { some: {} } }, include: { splits: true } });
    expect(split.length).toBeGreaterThan(0);
    for (const order of split) {
      expect(order.splits.length).toBeGreaterThanOrEqual(2);
      expect(order.splits.every((p) => p.status === 'paid')).toBe(true);
      const sum = order.splits.reduce((acc, p) => acc + Math.round(Number(p.amount) * 100), 0);
      expect(sum).toBe(Math.round(Number(order.totalAmount) * 100));
    }

    const shifts = await prisma.cashShift.findMany({ where: { tenantId, status: 'closed' } });
    expect(shifts.length).toBeGreaterThan(14);
    let withDifference = 0;
    for (const shift of shifts) {
      const [cashOrders, cashParts, movementsIn, movementsOut, lastOrder] = await Promise.all([
        prisma.order.aggregate({
          where: { tenantId, cashShiftId: shift.id, status: 'paid', paymentMethod: 'cash', splits: { none: {} } },
          _sum: { totalAmount: true },
        }),
        prisma.orderSplit.aggregate({
          where: { tenantId, cashShiftId: shift.id, status: 'paid', paymentMethod: 'cash' },
          _sum: { amount: true },
        }),
        prisma.cashMovement.aggregate({ where: { tenantId, cashShiftId: shift.id, type: 'in' }, _sum: { amount: true } }),
        prisma.cashMovement.aggregate({ where: { tenantId, cashShiftId: shift.id, type: 'out' }, _sum: { amount: true } }),
        prisma.order.findFirst({ where: { tenantId, cashShiftId: shift.id }, orderBy: { createdAt: 'desc' } }),
      ]);
      const expected = computeExpectedCash({
        openingCash: Number(shift.openingCash),
        paidCashSales: Number(cashOrders._sum.totalAmount ?? 0) + Number(cashParts._sum.amount ?? 0),
        movementsIn: Number(movementsIn._sum.amount ?? 0),
        movementsOut: Number(movementsOut._sum.amount ?? 0),
      });
      expect(Number(shift.expectedCash)).toBeCloseTo(expected, 2);
      expect(Number(shift.cashDifference)).toBeCloseTo(Number(shift.declaredCash) - expected, 2);
      expect(shift.closedAt!.getTime()).toBeGreaterThan(lastOrder!.createdAt.getTime());
      expect(shift.closedById).not.toBeNull();
      if (Number(shift.cashDifference) !== 0) withDifference += 1;
    }
    expect(withDifference).toBeGreaterThan(0);
    expect(withDifference).toBeLessThan(shifts.length);
  });

  it('gives every Mercado Pago QR order an approved payment that matches its total', async () => {
    const mpOrders = await prisma.order.findMany({ where: { tenantId, status: 'paid', paymentMethod: 'mp_qr' } });
    expect(mpOrders.length).toBeGreaterThan(0);
    for (const order of mpOrders) {
      const payments = await prisma.payment.findMany({ where: { orderId: order.id } });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ status: 'approved', method: 'mp_qr', needsReview: false });
      expect(payments[0]!.mpOrderId).toMatch(/^ORDDEMO/);
      expect(Number(payments[0]!.amount)).toBe(Number(order.totalAmount));
    }
    expect(await prisma.payment.count({ where: { tenantId } })).toBe(mpOrders.length);
  });

  it('covers 14 past business days with web orders and sales between 06:00 and 06:00', async () => {
    const today = businessDayOf(NOW);
    const orders = await prisma.order.findMany({ where: { tenantId }, select: { createdAt: true, channel: true, status: true } });
    const perDay = new Map<string, number>();
    for (const o of orders) perDay.set(businessDayOf(o.createdAt), (perDay.get(businessDayOf(o.createdAt)) ?? 0) + 1);
    expect(perDay.size).toBe(15);
    const past = [...perDay.entries()].filter(([day]) => day !== today).map(([, n]) => n);
    expect(Math.min(...past)).toBeGreaterThanOrEqual(40);
    expect(orders.some((o) => o.channel === 'web' && o.status === 'cancelled')).toBe(true);
    expect(orders.some((o) => o.channel === 'web' && o.status === 'paid')).toBe(true);
    expect(businessDayRange(today).end.getTime()).toBeGreaterThan(NOW.getTime());
  });

  it('leaves the current business day running: open shift, occupied tables, a named account, pending comandas and web orders', async () => {
    const open = await prisma.cashShift.findMany({ where: { tenantId, status: 'open' }, include: { cashRegister: true } });
    expect(open).toHaveLength(1);
    expect(open[0]!.cashRegister.name).toBe('Barra Principal');
    expect(open[0]!.openedAt.getTime()).toBeLessThan(NOW.getTime());

    const occupied = await prisma.order.findMany({ where: { tenantId, status: 'open', tableId: { not: null } } });
    expect(occupied.length).toBeGreaterThanOrEqual(3);
    expect(new Set(occupied.map((o) => o.tableId)).size).toBe(occupied.length);
    expect(await prisma.order.count({ where: { tenantId, status: 'open', accountName: 'Cumple de Caro' } })).toBe(1);
    expect(await prisma.order.count({ where: { tenantId, status: 'pending', channel: 'web' } })).toBe(2);

    for (const station of ['bar', 'kitchen'] as const) {
      expect(await prisma.orderItem.count({ where: { tenantId, station, prepStatus: 'pending', order: { status: 'open' } } })).toBeGreaterThan(0);
    }
    expect(await prisma.orderItem.count({ where: { tenantId, prepStatus: 'ready' } })).toBeGreaterThan(0);
    // History is fully delivered.
    expect(
      await prisma.orderItem.count({ where: { tenantId, prepStatus: { not: 'delivered' }, order: { status: 'paid' } } }),
    ).toBe(0);
    // Nothing happens in the future.
    expect(await prisma.order.count({ where: { tenantId, createdAt: { gt: NOW } } })).toBe(0);
    expect(await prisma.orderItem.count({ where: { tenantId, sentAt: { gt: NOW } } })).toBe(0);
  });

  it('never touches other tenants and gives the same counts when run twice', async () => {
    const otherBefore = await counts(other.tenantId);
    expect(otherBefore.products).toBe(1);
    const first = await counts(tenantId);
    const tenantBefore = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });

    await seedDemo(prisma, { now: NOW, bcryptRounds: 4 });

    expect(await counts(tenantId)).toEqual(first);
    expect(await counts(other.tenantId)).toEqual(otherBefore);
    const tenantAfter = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(tenantAfter.id).toBe(tenantBefore.id);
    expect(tenantAfter.passwordHash).toBe(tenantBefore.passwordHash);
    expect(await prisma.profile.count({ where: { tenantId } })).toBe(6);
  }, 120_000);

  it('keeps bar-demo output identical to the pre-refactor generator for a fixed date', async () => {
    expect(await counts(tenantId)).toEqual({
      orders: 1297,
      items: 3788,
      splits: 284,
      payments: 172,
      shifts: 23,
      movements: 20,
      products: 38,
      tables: 12,
    });
    const total = await prisma.order.aggregate({ where: { tenantId }, _sum: { totalAmount: true } });
    expect(Number(total._sum.totalAmount)).toBe(67231300);
  });
});

describe('seed-demo Standard business (S4)', () => {
  it('creates the Standard tenant with its six base roles, one register, ~25 products and three profiles', async () => {
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: standardId } });
    expect(tenant).toMatchObject({
      email: 'estandar@tano.local',
      slug: 'cerveceria-estandar',
      businessName: 'La Esquina Cervecería',
      plan: 'standard',
      whatsappNumber: '5493810000001',
    });
    expect(standardId).not.toBe(tenantId);
    expect(await prisma.role.count({ where: { tenantId: standardId } })).toBe(6);
    const registers = await prisma.cashRegister.findMany({ where: { tenantId: standardId } });
    expect(registers.map((r) => r.name)).toEqual(['Caja Principal']);
    const products = await prisma.product.count({ where: { tenantId: standardId } });
    expect(products).toBeGreaterThanOrEqual(22);
    expect(products).toBeLessThanOrEqual(30);
    const profiles = await prisma.profile.findMany({ where: { tenantId: standardId }, include: { role: true } });
    expect(profiles.map((p) => `${p.name}:${p.role.name}`).sort()).toEqual(
      ['Paula:Administrador', 'Diego:Encargado', 'Vale:Cajero'].sort(),
    );
  });

  it('has no Premium features: no tables, splits, named accounts, Mercado Pago payments or kitchen states', async () => {
    expect(await prisma.table.count({ where: { tenantId: standardId } })).toBe(0);
    expect(await prisma.orderSplit.count({ where: { tenantId: standardId } })).toBe(0);
    expect(await prisma.payment.count({ where: { tenantId: standardId } })).toBe(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, tableId: { not: null } } })).toBe(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, accountName: { not: null } } })).toBe(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, paymentMethod: 'mp_qr' } })).toBe(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, status: 'open' } })).toBe(0);
    // Items stay as the API stores them for counter sales: sent, never advanced.
    expect(
      await prisma.orderItem.count({
        where: { tenantId: standardId, OR: [{ prepStatus: { not: 'pending' } }, { readyAt: { not: null } }, { deliveredAt: { not: null } }] },
      }),
    ).toBe(0);
  });

  it('has believable Standard history: paid sales with several methods, voids, movements, closes with differences, web orders', async () => {
    const paid = await prisma.order.findMany({ where: { tenantId: standardId, status: 'paid' } });
    expect(paid.length).toBeGreaterThan(200);
    expect(new Set(paid.map((o) => o.paymentMethod))).toEqual(new Set(['cash', 'card', 'transfer', 'qr']));
    for (const order of paid) {
      expect(order.cashRegisterId).not.toBeNull();
      expect(order.cashShiftId).not.toBeNull();
      expect(order.createdById).not.toBeNull();
    }
    const voided = await prisma.order.findMany({ where: { tenantId: standardId, status: 'cancelled', channel: 'pos' } });
    expect(voided.length).toBeGreaterThan(0);
    for (const order of voided) {
      expect(order.authorizedById).not.toBeNull();
      expect(order.cancelReason).toBeTruthy();
    }
    expect(await prisma.cashMovement.count({ where: { tenantId: standardId } })).toBeGreaterThan(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, channel: 'web', status: 'cancelled' } })).toBeGreaterThan(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, channel: 'web', status: 'paid' } })).toBeGreaterThan(0);
    expect(await prisma.order.count({ where: { tenantId: standardId, channel: 'web', status: 'pending' } })).toBe(2);

    const closed = await prisma.cashShift.findMany({ where: { tenantId: standardId, status: 'closed' } });
    expect(closed).toHaveLength(14);
    expect(closed.some((s) => Number(s.cashDifference) !== 0)).toBe(true);
    expect(closed.some((s) => Number(s.cashDifference) === 0)).toBe(true);
    const open = await prisma.cashShift.findMany({ where: { tenantId: standardId, status: 'open' }, include: { cashRegister: true } });
    expect(open).toHaveLength(1);
    expect(open[0]!.cashRegister.name).toBe('Caja Principal');
    expect(await prisma.order.count({ where: { tenantId: standardId, createdAt: { gt: NOW } } })).toBe(0);
  });

  it('keeps invariants: ticket numbers, totals and expected cash', async () => {
    const orders = await prisma.order.findMany({
      where: { tenantId: standardId },
      orderBy: { ticketNumber: 'asc' },
      include: { items: true },
    });
    orders.forEach((order, i) => {
      expect(order.ticketNumber).toBe(i + 1);
      if (i > 0) expect(order.createdAt.getTime()).toBeGreaterThanOrEqual(orders[i - 1]!.createdAt.getTime());
      expect(Number(order.totalAmount)).toBe(order.items.reduce((acc, item) => acc + Number(item.subtotal), 0));
    });
    const shifts = await prisma.cashShift.findMany({ where: { tenantId: standardId, status: 'closed' } });
    for (const shift of shifts) {
      const [cash, movementsIn, movementsOut] = await Promise.all([
        prisma.order.aggregate({
          where: { tenantId: standardId, cashShiftId: shift.id, status: 'paid', paymentMethod: 'cash' },
          _sum: { totalAmount: true },
        }),
        prisma.cashMovement.aggregate({ where: { tenantId: standardId, cashShiftId: shift.id, type: 'in' }, _sum: { amount: true } }),
        prisma.cashMovement.aggregate({ where: { tenantId: standardId, cashShiftId: shift.id, type: 'out' }, _sum: { amount: true } }),
      ]);
      const expected = computeExpectedCash({
        openingCash: Number(shift.openingCash),
        paidCashSales: Number(cash._sum.totalAmount ?? 0),
        movementsIn: Number(movementsIn._sum.amount ?? 0),
        movementsOut: Number(movementsOut._sum.amount ?? 0),
      });
      expect(Number(shift.expectedCash)).toBeCloseTo(expected, 2);
      expect(Number(shift.cashDifference)).toBeCloseTo(Number(shift.declaredCash) - expected, 2);
    }
  });

  it('is idempotent and leaves the Premium bar and other tenants alone', async () => {
    const before = { standard: await counts(standardId), bar: await counts(tenantId), other: await counts(other.tenantId) };
    const tenantBefore = await prisma.tenant.findUniqueOrThrow({ where: { id: standardId } });
    await seedDemo(prisma, { now: NOW, bcryptRounds: 4 });
    expect(await counts(standardId)).toEqual(before.standard);
    expect(await counts(tenantId)).toEqual(before.bar);
    expect(await counts(other.tenantId)).toEqual(before.other);
    const tenantAfter = await prisma.tenant.findUniqueOrThrow({ where: { id: standardId } });
    expect(tenantAfter.id).toBe(tenantBefore.id);
    expect(tenantAfter.passwordHash).toBe(tenantBefore.passwordHash);
    expect(await prisma.profile.count({ where: { tenantId: standardId } })).toBe(3);
    expect(await prisma.tenant.count({ where: { slug: { in: ['bar-demo', 'cerveceria-estandar'] } } })).toBe(2);
  }, 120_000);
});
