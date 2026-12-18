import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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

const app = createApp();
let a: TenantFixture;
let shiftId: number;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await makePremium(a.tenantId);
  shiftId = await openShiftFor(a);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function loginWithPermissions(permissions: string[]) {
  const role = await prisma.role.create({
    data: {
      tenantId: a.tenantId,
      name: `Rol ${permissions.join('+') || 'nada'}`,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  const profile = await createOperatorProfile(a.tenantId, role.id, 'Operador');
  return loginOperator(app, { ...a, profileId: profile.id });
}

const sale = () => ({
  cashRegisterId: a.cashRegisterId,
  cashShiftId: shiftId,
  paymentMethod: 'cash',
  items: [{ productId: a.productId, quantity: 1 }],
});

describe('S1 counter sales (Caja) need orders.create plus cash.open or cash.close', () => {
  it('orders.create alone (a waiter) cannot create a counter sale', async () => {
    const agent = await loginWithPermissions(['orders.create', 'tables.open']);
    const res = await agent.post('/api/orders').send(sale());
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PERMISSION_REQUIRED');
    expect(await prisma.order.count({ where: { tenantId: a.tenantId } })).toBe(0);
  });

  it('cash.open or cash.close without orders.create cannot sell either', async () => {
    for (const permission of ['cash.open', 'cash.close']) {
      const agent = await loginWithPermissions([permission]);
      expect((await agent.post('/api/orders').send(sale())).status).toBe(403);
    }
  });

  it('orders.create with cash.open, or with cash.close, can sell', async () => {
    for (const permission of ['cash.open', 'cash.close']) {
      const agent = await loginWithPermissions(['orders.create', permission]);
      expect((await agent.post('/api/orders').send(sale())).status).toBe(201);
    }
  });

  it('the administrator still sells, and a waiter still loads items on a table', async () => {
    const admin = await loginOperator(app, a);
    expect((await admin.post('/api/orders').send(sale())).status).toBe(201);

    const waiter = await loginWithPermissions(['orders.create', 'tables.open']);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await waiter
      .post(`/api/tables/${table.id}/open`)
      .send({ items: [{ productId: a.productId, quantity: 1 }] });
    expect(opened.status).toBe(201);
  });
});
