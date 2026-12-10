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

describe('HU-1.5 roles and editable permissions', () => {
  it('preloads all 6 base roles for a new tenant', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/roles');
    expect(res.status).toBe(200);

    const names = (res.body.data as Array<{ name: string }>).map((r) => r.name);
    expect(names).toEqual(['Administrador', 'Encargado', 'Cajero', 'Mozo', 'Barra', 'Cocina']);

    const adminRole = res.body.data.find((r: { name: string }) => r.name === 'Administrador');
    expect(adminRole.isSystem).toBe(true);
  });

  it('forbids editing the Administrador system role (403)', async () => {
    const agent = await loginOperator(app, a);
    const adminRoleId = a.roles['Administrador']!.id;

    const res = await agent
      .patch(`/api/roles/${adminRoleId}`)
      .send({ name: 'Super', permissions: ['orders.create'] });
    expect(res.status).toBe(403);
  });

  it('enforces edited role permissions on the server (403 PERMISSION_REQUIRED)', async () => {
    const adminAgent = await loginOperator(app, a);
    const cajeroRoleId = a.roles['Cajero']!.id;
    const cashier = await createOperatorProfile(a.tenantId, cajeroRoleId, 'Cajero Uno', '2468');

    // Remove catalog.edit (Cajero doesn't have it) and also remove orders.create from Cajero.
    const editRes = await adminAgent
      .patch(`/api/roles/${cajeroRoleId}`)
      .send({ permissions: ['catalog.view', 'cash.open', 'cash.close'] });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.permissions).toEqual(['catalog.view', 'cash.open', 'cash.close']);

    const cashierAgent = await loginTenant(app, a.email);
    const loginRes = await cashierAgent
      .post('/api/profiles/pin-login')
      .send({ profileId: cashier.id, pin: '2468' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.role).toBe('Cajero');
    expect(loginRes.body.data.permissions).toEqual(['catalog.view', 'cash.open', 'cash.close']);

    const shift = await cashierAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    expect(shift.status).toBe(201);

    const blockedOrder = await cashierAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift.body.data.id,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(blockedOrder.status).toBe(403);
    expect(blockedOrder.body.code).toBe('PERMISSION_REQUIRED');
  });

  it('creates custom roles, isolates them per tenant, and manages operational profiles', async () => {
    const adminAgent = await loginOperator(app, a);

    const createdRole = await adminAgent
      .post('/api/roles')
      .send({ name: 'Sommelier', permissions: ['catalog.view', 'catalog.availability'] });
    expect(createdRole.status).toBe(201);

    const foreignPatch = await adminAgent
      .patch(`/api/roles/${b.roles['Cajero']!.id}`)
      .send({ permissions: ['catalog.view'] });
    expect(foreignPatch.status).toBe(404);

    const createdProfile = await adminAgent.post('/api/profiles').send({
      name: 'Sofi',
      roleId: createdRole.body.data.id,
      pin: '4321',
    });
    expect(createdProfile.status).toBe(201);
    expect(createdProfile.body.data).toMatchObject({ name: 'Sofi', role: 'Sommelier' });

    const sofiAgent = await loginTenant(app, a.email);
    await sofiAgent
      .post('/api/profiles/pin-login')
      .send({ profileId: createdProfile.body.data.id, pin: '4321' });

    const toggleAvail = await sofiAgent
      .patch(`/api/products/${a.productId}`)
      .send({ isAvailable: false });
    expect(toggleAvail.status).toBe(200);

    const editPrice = await sofiAgent
      .patch(`/api/products/${a.productId}`)
      .send({ price: 9999 });
    expect(editPrice.status).toBe(403);
    expect(editPrice.body.code).toBe('PERMISSION_REQUIRED');

    const meRes = await sofiAgent.get('/api/profiles/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.permissions).toEqual(['catalog.view', 'catalog.availability']);
  });

  it('validates supervisor PIN authorization and locks after 5 wrong attempts', async () => {
    const cajeroRoleId = a.roles['Cajero']!.id;
    const mozoRoleId = a.roles['Mozo']!.id;
    const cashier = await createOperatorProfile(a.tenantId, cajeroRoleId, 'Cajero Dos', '2222');
    const waiter = await createOperatorProfile(a.tenantId, mozoRoleId, 'Mozo Uno', '3333');

    const cashierAgent = await loginTenant(app, a.email);
    await cashierAgent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2222' });

    // Cajero lacks settings.cash_registers; verifyPin endpoint or protected route is tested.
    // Test via PATCH /api/cash-registers/:id with PIN override? No, wait: we test verify-pin or orders/void in T2.
    // Let's test POST /api/profiles/authorize-pin here to cover verifyTenantProfilePin directly too!
    const denied = await cashierAgent.post('/api/profiles/authorize-pin').send({
      profileId: waiter.id,
      pin: '3333',
      permission: 'orders.void',
    });
    expect(denied.status).toBe(403);

    for (let i = 0; i < 5; i++) {
      const bad = await cashierAgent.post('/api/profiles/authorize-pin').send({
        profileId: a.profileId,
        pin: '9999',
        permission: 'orders.void',
      });
      expect(bad.status).toBe(401);
    }

    const locked = await cashierAgent.post('/api/profiles/authorize-pin').send({
      profileId: a.profileId,
      pin: PIN,
      permission: 'orders.void',
    });
    expect(locked.status).toBe(423);

    // Unlock admin manually to test valid override
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { failedPinAttempts: 0, lockedUntil: null },
    });

    const ok = await cashierAgent.post('/api/profiles/authorize-pin').send({
      profileId: a.profileId,
      pin: PIN,
      permission: 'orders.void',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ id: a.profileId, authorized: true });
  });
});

