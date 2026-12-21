import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, openShiftFor, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;
let shiftId: number;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  shiftId = await openShiftFor(a);
});

afterAll(async () => {
  await prisma.$disconnect();
});

function comandaBody(extra: Record<string, unknown> = {}) {
  return {
    cashRegisterId: a.cashRegisterId,
    cashShiftId: shiftId,
    deferPayment: true,
    customerName: 'Mesa 4',
    items: [{ productId: a.productId, quantity: 2 }],
    ...extra,
  };
}

describe('open comandas on the Caja (any plan)', () => {
  it('creates an open order labelled by the cashier, without payment', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.post('/api/orders').send(comandaBody());

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'open', customerName: 'Mesa 4', channel: 'pos' });
    expect(Number(res.body.data.totalAmount)).toBe(2000);
    // Counter sales that are not deferred keep being paid on the spot.
    const sale = await agent.post('/api/orders').send({ ...comandaBody(), deferPayment: false });
    expect(sale.body.data.status).toBe('paid');
  });

  it('requires a name for a deferred comanda', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.post('/api/orders').send(comandaBody({ customerName: '  ' }));
    expect(res.status).toBe(400);
  });

  it('lists only the open comandas with ?status=open', async () => {
    const agent = await loginOperator(app, a);
    await agent.post('/api/orders').send(comandaBody({ customerName: 'Mesa 1' }));
    await agent.post('/api/orders').send({ ...comandaBody(), deferPayment: false });

    const all = await agent.get('/api/orders');
    expect(all.body.data).toHaveLength(2);
    const open = await agent.get('/api/orders?status=open');
    expect(open.status).toBe(200);
    expect(open.body.data.map((o: { customerName: string }) => o.customerName)).toEqual(['Mesa 1']);
  });

  it('adds items, charges it and turns it paid with the chosen method', async () => {
    const agent = await loginOperator(app, a);
    const created = await agent.post('/api/orders').send(comandaBody());
    const id = created.body.data.id as number;

    const more = await agent.post(`/api/orders/${id}/items`).send({ items: [{ productId: a.productId, quantity: 1 }] });
    expect(more.status).toBe(201);
    expect(Number(more.body.data.totalAmount)).toBe(3000);

    const charged = await agent.post(`/api/orders/${id}/charge`).send({ paymentMethod: 'card' });
    expect(charged.status).toBe(200);
    expect(charged.body.data).toMatchObject({ status: 'paid', paymentMethod: 'card' });
    expect((await agent.get('/api/orders?status=open')).body.data).toHaveLength(0);
  });

  it('blocks closing the shift while a comanda is open, and allows it once charged', async () => {
    const agent = await loginOperator(app, a);
    const created = await agent.post('/api/orders').send(comandaBody());
    const id = created.body.data.id as number;

    const blocked = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 0 });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code ?? blocked.body.error?.code).toBe('OPEN_ORDERS');

    await agent.post(`/api/orders/${id}/charge`).send({ paymentMethod: 'cash', cashReceived: 2000 });
    const closed = await agent.post(`/api/cash-shifts/${shiftId}/close`).send({ declaredCash: 2000 });
    expect(closed.status).toBe(200);
  });

  it('can void an open comanda', async () => {
    const agent = await loginOperator(app, a);
    const created = await agent.post('/api/orders').send(comandaBody());
    const res = await agent.post(`/api/orders/${created.body.data.id}/void`).send({ reason: 'se fueron' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });
});
