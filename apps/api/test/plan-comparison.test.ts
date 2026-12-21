import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, makePremium, openShiftFor, resetDatabase, type TenantFixture } from './helpers.js';

/**
 * The same working day run against a Standard and a Premium business, to compare what each plan can do:
 * counter sale, comanda kept open until charged, kitchen/bar screen, tables and the web orders inbox.
 * Every observation lands in `matrix`, printed at the end as a side-by-side table.
 */
const app = createApp();
type PlanName = 'standard' | 'premium';
const matrix: Record<string, Record<PlanName, string>> = {};
const note = (flow: string, plan: PlanName, observed: string) => {
  (matrix[flow] ??= {} as Record<PlanName, string>)[plan] = observed;
};

afterAll(async () => {
  console.table(matrix);
  await prisma.$disconnect();
});

describe.each<PlanName>(['standard', 'premium'])('%s plan working day', (plan) => {
  let t: TenantFixture;
  let shiftId: number;

  beforeEach(async () => {
    await resetDatabase();
    t = await createTenant(plan);
    if (plan === 'premium') await makePremium(t.tenantId);
    await prisma.tenant.update({ where: { id: t.tenantId }, data: { whatsappNumber: '5491155551234' } });
    shiftId = await openShiftFor(t);
  });

  const line = (quantity = 1) => ({ productId: t.productId, quantity });
  const comanda = (name = 'Mesa 4') => ({
    cashRegisterId: t.cashRegisterId,
    cashShiftId: shiftId,
    deferPayment: true,
    customerName: name,
    items: [line(2)],
  });

  it('counter sale: paid on the spot, its items carry station and prep status either way', async () => {
    const agent = await loginOperator(app, t);
    const res = await agent
      .post('/api/orders')
      .send({ cashRegisterId: t.cashRegisterId, cashShiftId: shiftId, paymentMethod: 'cash', items: [line(2)] });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('paid');
    expect(res.body.data.items[0]).toMatchObject({ station: 'bar', prepStatus: 'pending' });
    note('counter sale (cash)', plan, `${res.body.data.status}, item prepStatus=${res.body.data.items[0].prepStatus}`);
  });

  it('comanda: opened by the cashier, charged later, one status for the whole order', async () => {
    const agent = await loginOperator(app, t);
    const created = await agent.post('/api/orders').send(comanda());
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('open');

    const open = await agent.get('/api/orders?status=open');
    expect(open.body.data).toHaveLength(1);

    const blocked = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 0 });
    expect(blocked.status).toBe(409);

    const paid = await agent
      .post(`/api/orders/${created.body.data.id}/charge`)
      .send({ paymentMethod: 'cash', cashReceived: 2000 });
    expect(paid.body.data.status).toBe('paid');
    note('comanda open → charged', plan, `open → ${paid.body.data.status}; shift close blocked while open: ${blocked.status}`);
  });

  it('kitchen/bar screen: Premium shows the comanda, Standard is blocked', async () => {
    const agent = await loginOperator(app, t);
    await agent.post('/api/orders').send(comanda());
    const kds = await agent.get('/api/kds?station=bar');
    if (plan === 'premium') {
      expect(kds.status).toBe(200);
      expect(kds.body.data.tickets).toHaveLength(1);
      note('bar/kitchen screen', plan, `200, ${kds.body.data.tickets.length} ticket(s) with per-item "Listo"`);
    } else {
      expect(kds.status).toBe(403);
      expect(kds.body.code).toBe('PLAN_REQUIRED');
      note('bar/kitchen screen', plan, `403 ${kds.body.code}`);
    }
  });

  it('tables and open accounts: Premium only', async () => {
    const agent = await loginOperator(app, t);
    const account = await agent.post('/api/tables/accounts').send({ accountName: 'Juan', items: [line()] });
    if (plan === 'premium') {
      expect(account.status).toBe(201);
      note('tables / named accounts', plan, '201 account opened (items wait as drafts until "Enviar")');
    } else {
      expect(account.status).toBe(403);
      note('tables / named accounts', plan, `403 ${account.body.code}`);
    }
  });

  it('web order: inbox → accept → charge works on both plans; only Premium can follow the items', async () => {
    const agent = await loginOperator(app, t);
    const placed = await request(app)
      .post(`/api/public/menu/bar-${plan}/orders`)
      .send({
        customerName: 'Ana Pérez',
        customerPhone: '+54 9 11 5555-1234',
        fulfillment: 'pickup',
        items: [line(2)],
      });
    expect(placed.status).toBe(201);
    const id = placed.body.data.id as number;

    const inbox = await agent.get('/api/web-orders');
    expect(inbox.status).toBe(200);
    expect(inbox.body.data.map((o: { id: number }) => o.id)).toContain(id);

    const accepted = await agent
      .post(`/api/web-orders/${id}/accept`)
      .send({ cashRegisterId: t.cashRegisterId });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('open');

    const tracking = await agent.get('/api/kds/tracking');
    const trackingNote =
      plan === 'premium'
        ? `kds/tracking 200, ${tracking.body.data.activeOrdersCount} active order(s)`
        : `kds/tracking ${tracking.status} ${tracking.body.code}`;

    const charged = await agent.post(`/api/web-orders/${id}/charge`).send({ paymentMethod: 'transfer' });
    expect(charged.status).toBe(200);
    expect(charged.body.data.status).toBe('paid');
    note('web order accept → charge', plan, `pending → open → paid; ${trackingNote}`);
    expect(tracking.status).toBe(plan === 'premium' ? 200 : 403);
  });

  it('web order left open blocks the shift close, like a comanda', async () => {
    const agent = await loginOperator(app, t);
    const placed = await request(app)
      .post(`/api/public/menu/bar-${plan}/orders`)
      .send({ customerName: 'Luis Gómez', customerPhone: '+54 9 11 5555-9999', fulfillment: 'pickup', items: [line()] });
    await agent.post(`/api/web-orders/${placed.body.data.id}/accept`).send({ cashRegisterId: t.cashRegisterId });
    const close = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 0 });
    expect(close.status).toBe(409);
    expect(close.body.code ?? close.body.error?.code).toBe('OPEN_ORDERS');
    note('close shift with an accepted web order', plan, `${close.status} OPEN_ORDERS`);
  });
});
