import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  PIN,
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

describe('HU-1.1 item notes & HU-1.5 order voiding with PIN override', () => {
  it('persists optional note on order items and keeps price snapshot after catalog edits', async () => {
    const agent = await loginOperator(app, a);
    const shift = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });

    const order = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift.body.data.id,
      paymentMethod: 'cash',
      items: [
        { productId: a.productId, quantity: 1, note: '  sin cebolla  ' },
        { productId: a.productId, quantity: 1, note: '   ' },
      ],
    });
    expect(order.status).toBe(201);
    expect(order.body.data.items[0].note).toBe('sin cebolla');
    expect(order.body.data.items[1].note).toBeNull();

    // Update product price afterwards: historical order item keeps original price
    await agent.patch(`/api/products/${a.productId}`).send({ price: 9999 });
    const list = await agent.get('/api/orders');
    expect(Number(list.body.data[0].items[0].unitPrice)).toBe(1000);
  });

  it('forbids voiding when orders.void is removed from Cajero (403) and allows supervisor PIN override (200)', async () => {
    const adminAgent = await loginOperator(app, a);
    const cajeroRoleId = a.roles['Cajero']!.id;
    const cashier = await createOperatorProfile(a.tenantId, cajeroRoleId, 'Cajero Anula', '2468');

    // Remove orders.void from Cajero
    await adminAgent.patch(`/api/roles/${cajeroRoleId}`).send({
      permissions: ['orders.create', 'cash.open', 'cash.close', 'catalog.view'],
    });

    const cashierAgent = await loginTenant(app, a.email);
    await cashierAgent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2468' });

    const shift = await cashierAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    const order = await cashierAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift.body.data.id,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 2 }],
    });
    expect(order.status).toBe(201);

    // Without permission -> 403 PERMISSION_REQUIRED
    const forbidden = await cashierAgent.post(`/api/orders/${order.body.data.id}/void`).send({});
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('PERMISSION_REQUIRED');

    // With supervisor PIN override -> 200 and records authorizedById + cancelledById
    const voided = await cashierAgent.post(`/api/orders/${order.body.data.id}/void`).send({
      reason: 'Error de carga',
      authorization: { profileId: a.profileId, pin: PIN },
    });
    expect(voided.status).toBe(200);
    expect(voided.body.data.status).toBe('cancelled');
    expect(voided.body.data.cancelledById).toBe(cashier.id);
    expect(voided.body.data.authorizedById).toBe(a.profileId);
    expect(voided.body.data.cancelReason).toBe('Error de carga');

    // Second void -> 409
    const doubleVoid = await adminAgent.post(`/api/orders/${order.body.data.id}/void`).send({});
    expect(doubleVoid.status).toBe(409);

    // Foreign tenant order -> 404
    const foreignAgent = await loginOperator(app, b);
    const foreignVoid = await foreignAgent.post(`/api/orders/${order.body.data.id}/void`).send({});
    expect(foreignVoid.status).toBe(404);
  });

  it('POS sales list excludes pending web orders but keeps the POS sale (D2)', async () => {
    const agent = await loginOperator(app, a);
    const shift = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    const sale = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift.body.data.id,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(sale.status).toBe(201);
    await prisma.order.create({
      data: {
        tenantId: a.tenantId,
        ticketNumber: 999,
        channel: 'web',
        status: 'pending',
        totalAmount: 1000,
        fulfillment: 'pickup',
        customerName: 'Ana',
        customerPhone: '1',
      },
    });
    const list = await agent.get('/api/orders');
    expect(list.status).toBe(200);
    const ids = list.body.data.map((o: { id: number }) => o.id);
    expect(ids).toContain(sale.body.data.id);
    expect(list.body.data.some((o: { channel: string; status: string }) => o.channel === 'web' && o.status === 'pending')).toBe(false);
  });
});
