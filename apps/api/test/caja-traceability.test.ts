import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { loginCookie, openStream as openStreamAt, startSseServer, type SseServer } from './sse-harness.js';

const app = createApp();
let sse: SseServer;
let a: TenantFixture;
let b: TenantFixture;
let burgerId: number;
const aborts: AbortController[] = [];

beforeAll(async () => {
  sse = await startSseServer();
});

afterAll(async () => {
  sse.close();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  await makePremium(a.tenantId);
  await makePremium(b.tenantId);
  const burger = await prisma.product.create({
    data: { tenantId: a.tenantId, categoryId: a.categoryId, name: 'Hamburguesa', price: 5000, station: 'kitchen' },
  });
  burgerId = burger.id;
});

afterEach(() => {
  for (const c of aborts.splice(0)) c.abort();
});

async function loginAs(roleName: string, name: string) {
  const profile = await createOperatorProfile(a.tenantId, a.roles[roleName]!.id, name);
  return {
    profile,
    agent: await loginOperator(app, { ...a, profileId: profile.id }),
  };
}

describe('POW-250: counter (Caja) customer identification & KDS destination labels', () => {
  it('stores optional customerName on Caja sales and shows "Mostrador #N · Cliente" in KDS and tracking', async () => {
    const { agent: cashier } = await loginAs('Cajero', 'Sofi');
    const { agent: cook } = await loginAs('Cocina', 'Rami');
    const shiftId = await openShiftFor(a);

    const sale = await cashier.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      customerName: '  Juan Pérez  ',
      items: [{ productId: burgerId, quantity: 2, note: 'bien cocida' }],
    });
    expect(sale.status).toBe(201);
    expect(sale.body.data.customerName).toBe('Juan Pérez');
    const ticketNo = sale.body.data.ticketNumber as number;

    const kds = await cook.get('/api/kds?station=kitchen');
    expect(kds.status).toBe(200);
    expect(kds.body.data.tickets).toHaveLength(1);
    expect(kds.body.data.tickets[0]).toMatchObject({
      orderId: sale.body.data.id,
      ticketNumber: ticketNo,
      origin: 'counter',
      customerName: 'Juan Pérez',
      label: `Mostrador #${ticketNo} · Juan Pérez`,
    });

    const tracking = await cashier.get(`/api/kds/tracking?cashShiftId=${shiftId}`);
    expect(tracking.status).toBe(200);
    expect(tracking.body.data.activeOrdersCount).toBe(1);
    expect(tracking.body.data.readyItemsCount).toBe(0);
    expect(tracking.body.data.orders[0]).toMatchObject({
      id: sale.body.data.id,
      origin: 'counter',
      label: `Mostrador #${ticketNo} · Juan Pérez`,
    });
  });
});

describe('POW-250: pending -> ready -> picked_up -> delivered lifecycle & operator attribution', () => {
  it('records different operators when one picks up (Retirado) and another delivers (Entregado)', async () => {
    const { agent: cashier, profile: cashierProfile } = await loginAs('Cajero', 'Sofi');
    const { agent: waiter, profile: waiterProfile } = await loginAs('Mozo', 'Nico');
    const { agent: cook } = await loginAs('Cocina', 'Rami');
    const shiftId = await openShiftFor(a);

    const sale = await cashier.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      customerName: 'Camila',
      items: [{ productId: burgerId, quantity: 1 }],
    });
    const itemId = sale.body.data.items[0].id as number;

    // Cannot pick up while still pending in kitchen
    expect((await waiter.post(`/api/kds/items/${itemId}/pickup`)).status).toBe(409);

    // Kitchen marks ready
    expect((await cook.post(`/api/kds/items/${itemId}/ready`)).status).toBe(204);

    const trackingReady = await cashier.get(`/api/kds/tracking?cashShiftId=${shiftId}`);
    expect(trackingReady.body.data.readyItemsCount).toBe(1);
    expect(trackingReady.body.data.orders[0].items[0].prepStatus).toBe('ready');

    // Waiter picks up from kitchen
    expect((await waiter.post(`/api/kds/items/${itemId}/pickup`)).status).toBe(204);
    // A second pickup gets 409
    expect((await cashier.post(`/api/kds/items/${itemId}/pickup`)).status).toBe(409);

    // Kitchen board "recentlyReady" shows who picked up the item
    const kdsAfterPickup = await cook.get('/api/kds?station=kitchen');
    expect(kdsAfterPickup.body.data.recentlyReady[0]).toMatchObject({
      id: itemId,
      prepStatus: 'picked_up',
      pickedUpByName: 'Nico',
    });

    // Cashier delivers at counter -> keeps Nico as pickedUpBy and records Sofi as deliveredBy
    expect((await cashier.post(`/api/kds/items/${itemId}/delivered`)).status).toBe(204);

    const trackingDone = await cashier.get(`/api/kds/tracking?cashShiftId=${shiftId}`);
    expect(trackingDone.body.data.readyItemsCount).toBe(0);
    expect(trackingDone.body.data.activeOrdersCount).toBe(0);
    expect(trackingDone.body.data.orders[0].items[0]).toMatchObject({
      id: itemId,
      prepStatus: 'delivered',
      pickedUpBy: { id: waiterProfile.id, name: 'Nico' },
      deliveredBy: { id: cashierProfile.id, name: 'Sofi' },
    });

    // Shift sales audit also includes customerName, prepStatus and operators
    const admin = await loginOperator(app, a);
    const shiftOrders = await admin.get(`/api/cash-shifts/${shiftId}/orders`);
    expect(shiftOrders.status).toBe(200);
    expect(shiftOrders.body.data.orders[0]).toMatchObject({
      customerName: 'Camila',
      items: [
        {
          id: itemId,
          prepStatus: 'delivered',
          pickedUpBy: { id: waiterProfile.id, name: 'Nico' },
          deliveredBy: { id: cashierProfile.id, name: 'Sofi' },
        },
      ],
    });
  });

  it('allows direct ready -> delivered handoff and attributes both pickup and delivery to that operator', async () => {
    const { agent: cashier, profile: cashierProfile } = await loginAs('Cajero', 'Sofi');
    const { agent: bar } = await loginAs('Barra', 'Juli');
    const shiftId = await openShiftFor(a);

    const sale = await cashier.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 2 }],
    });
    const itemId = sale.body.data.items[0].id as number;

    expect((await bar.post(`/api/kds/items/${itemId}/ready`)).status).toBe(204);
    expect((await cashier.post(`/api/kds/items/${itemId}/delivered`)).status).toBe(204);

    const row = await prisma.orderItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(row.prepStatus).toBe('delivered');
    expect(row.pickedUpById).toBe(cashierProfile.id);
    expect(row.deliveredById).toBe(cashierProfile.id);
    expect(row.pickedUpAt).not.toBeNull();
    expect(row.deliveredAt).not.toBeNull();
  });

  it('supports batch order pickup and batch order delivery, and blocks station-only roles (403) and foreign tenants (404)', async () => {
    const { agent: cashier, profile: cashierProfile } = await loginAs('Cajero', 'Sofi');
    const { agent: bar } = await loginAs('Barra', 'Juli');
    const { agent: cook } = await loginAs('Cocina', 'Rami');
    const shiftId = await openShiftFor(a);

    const sale = await cashier.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'card',
      items: [
        { productId: a.productId, quantity: 1 },
        { productId: burgerId, quantity: 1 },
      ],
    });
    const orderId = sale.body.data.id as number;
    const beerId = sale.body.data.items.find((i: { station: string }) => i.station === 'bar').id as number;
    const burgerItemId = sale.body.data.items.find((i: { station: string }) => i.station === 'kitchen').id as number;

    await bar.post(`/api/kds/items/${beerId}/ready`);
    await cook.post(`/api/kds/items/${burgerItemId}/ready`);

    // Station-only role cannot pick up or deliver
    expect((await bar.post(`/api/kds/items/${beerId}/pickup`)).status).toBe(403);
    expect((await bar.post(`/api/kds/orders/${orderId}/pickup`)).status).toBe(403);
    expect((await cook.post(`/api/kds/orders/${orderId}/delivered`)).status).toBe(403);

    // Foreign tenant gets 404
    const bAdmin = await loginOperator(app, b);
    expect((await bAdmin.post(`/api/kds/orders/${orderId}/pickup`)).status).toBe(404);
    expect((await bAdmin.post(`/api/kds/orders/${orderId}/delivered`)).status).toBe(404);

    // Batch pickup + batch delivery by cashier
    const picked = await cashier.post(`/api/kds/orders/${orderId}/pickup`).send({});
    expect(picked.status).toBe(200);
    expect(picked.body.data.updated).toBe(2);

    const delivered = await cashier.post(`/api/kds/orders/${orderId}/delivered`).send({});
    expect(delivered.status).toBe(200);
    expect(delivered.body.data.updated).toBe(2);

    const items = await prisma.orderItem.findMany({ where: { orderId } });
    expect(items.every((i) => i.prepStatus === 'delivered' && i.pickedUpById === cashierProfile.id)).toBe(true);
  });
});

describe('POW-250: real-time SSE caja-items-ready notifications', () => {
  it('notifies Caja operators when a counter sale becomes ready, and does NOT emit caja-items-ready for table orders', async () => {
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Sofi');
    const waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Nico');
    const bar = await createOperatorProfile(a.tenantId, a.roles['Barra']!.id, 'Juli');
    const shiftId = await openShiftFor(a);

    const cajaStream = await openStreamAt(sse.base, await loginCookie(sse.base, a, cashier.id), aborts);
    const mozoStream = await openStreamAt(sse.base, await loginCookie(sse.base, a, waiter.id), aborts);
    await cajaStream.read((t) => t.includes(': connected'));
    await mozoStream.read((t) => t.includes(': connected'));

    const cashierAgent = await loginOperator(app, { ...a, profileId: cashier.id });
    const barCookie = await loginCookie(sse.base, a, bar.id);

    const sale = await cashierAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      customerName: 'Lucas',
      items: [{ productId: a.productId, quantity: 2 }],
    });
    const saleItemId = sale.body.data.items[0].id as number;

    const readyRes = await fetch(`${sse.base}/api/kds/items/${saleItemId}/ready`, {
      method: 'POST',
      headers: { Cookie: barCookie },
    });
    expect(readyRes.status).toBe(204);

    const cajaEvent = await cajaStream.read((t) => t.includes('event: caja-items-ready'));
    expect(cajaEvent).toContain(`"orderId":${sale.body.data.id}`);
    expect(cajaEvent).toContain('Lucas');
    // Waiter without cash/web permissions does not receive caja-items-ready
    await mozoStream.expectNo('caja-items-ready');

    // Now test a table order: waiter gets items-ready, cashier does NOT get caja-items-ready for the table
    const table = await createTable(a.tenantId, 'Mesa 5');
    const waiterAgent = await loginOperator(app, { ...a, profileId: waiter.id });
    const opened = await waiterAgent.post(`/api/tables/${table.id}/open`).send({
      items: [{ productId: a.productId, quantity: 1 }],
    });
    await waiterAgent.post(`/api/tables/orders/${opened.body.data.id}/send`);
    const tableItemId = opened.body.data.items[0].id as number;

    const cajaStream2 = await openStreamAt(sse.base, await loginCookie(sse.base, a, cashier.id), aborts);
    await cajaStream2.read((t) => t.includes(': connected'));

    await fetch(`${sse.base}/api/kds/items/${tableItemId}/ready`, {
      method: 'POST',
      headers: { Cookie: barCookie },
    });
    await mozoStream.read((t) => t.includes('event: items-ready'));
    await cajaStream2.expectNo('caja-items-ready');
  });

  describe('review fixes', () => {
    async function counterSale(cashier: Awaited<ReturnType<typeof loginAs>>['agent'], shiftId: number, quantity = 1) {
      const sale = await cashier.post('/api/orders').send({
        cashRegisterId: a.cashRegisterId,
        cashShiftId: shiftId,
        paymentMethod: 'cash',
        items: [{ productId: burgerId, quantity }],
      });
      expect(sale.status).toBe(201);
      return { orderId: sale.body.data.id as number, itemId: sale.body.data.items[0].id as number };
    }

    it('does not pick up or deliver the ready items of a cancelled order', async () => {
      const { agent: cashier } = await loginAs('Cajero', 'Sofi');
      const { agent: cook } = await loginAs('Cocina', 'Rami');
      const admin = await loginOperator(app, a);
      const shiftId = await openShiftFor(a);
      const { orderId, itemId } = await counterSale(cashier, shiftId);
      expect((await cook.post(`/api/kds/items/${itemId}/ready`)).status).toBe(204);
      expect((await admin.post(`/api/orders/${orderId}/void`).send({ reason: 'error' })).status).toBe(200);

      expect((await cashier.post(`/api/kds/items/${itemId}/pickup`)).status).toBe(409);
      expect((await cashier.post(`/api/kds/items/${itemId}/delivered`)).status).toBe(409);
      expect((await cashier.post(`/api/kds/orders/${orderId}/pickup`)).status).toBe(409);
      expect((await cashier.post(`/api/kds/orders/${orderId}/delivered`)).status).toBe(409);
      const item = await prisma.orderItem.findUniqueOrThrow({ where: { id: itemId } });
      expect(item).toMatchObject({ prepStatus: 'ready', pickedUpById: null, deliveredById: null });
    });

    it('keeps an older undelivered order in tracking even when the shift has more than 100 newer orders', async () => {
      const { agent: cashier } = await loginAs('Cajero', 'Sofi');
      const { agent: cook } = await loginAs('Cocina', 'Rami');
      const shiftId = await openShiftFor(a);
      const oldest = await counterSale(cashier, shiftId);
      for (let i = 0; i < 100; i++) await counterSale(cashier, shiftId);
      expect((await cook.post(`/api/kds/items/${oldest.itemId}/ready`)).status).toBe(204);
      await prisma.order.update({ where: { id: oldest.orderId }, data: { createdAt: new Date(Date.now() - 3 * 3600_000) } });

      const tracking = await cashier.get(`/api/kds/tracking?cashShiftId=${shiftId}`);
      const ids = (tracking.body.data.orders as { id: number }[]).map((o) => o.id);
      expect(ids).toContain(oldest.orderId);
      expect(tracking.body.data.readyItemsCount).toBe(1);
      expect(tracking.body.data.activeOrdersCount).toBe(101);
    }, 60_000);

    it('still answers 204 when the Caja hint lookup fails after the item is ready', async () => {
      const { agent: cashier } = await loginAs('Cajero', 'Sofi');
      const { agent: cook } = await loginAs('Cocina', 'Rami');
      const shiftId = await openShiftFor(a);
      const { itemId } = await counterSale(cashier, shiftId);
      const spy = vi.spyOn(prisma.order, 'findFirst').mockRejectedValueOnce(new Error('db hiccup'));
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        expect((await cook.post(`/api/kds/items/${itemId}/ready`)).status).toBe(204);
      } finally {
        spy.mockRestore();
        errors.mockRestore();
      }
      const item = await prisma.orderItem.findUniqueOrThrow({ where: { id: itemId } });
      expect(item.prepStatus).toBe('ready');
    });
  });
});
