import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createOperatorProfile, createTenant, loginOperator, makePremium, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;

async function platformAgent() {
  await prisma.platformAdmin.create({
    data: { email: 'root@tano.test', name: 'Root', passwordHash: await bcrypt.hash('superpass-123', 4) },
  });
  const agent = request.agent(app);
  const res = await agent.post('/api/platform/auth/login').send({ email: 'root@tano.test', password: 'superpass-123' });
  if (res.status !== 200) throw new Error('platform login failed');
  return agent;
}

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a'); // Estándar, with its first Administrador
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('administrator cap (Estándar 1, Premium 3)', () => {
  it('platform: a Estándar bar already has its only administrator, so adding another is refused', async () => {
    const platform = await platformAgent();
    const res = await platform.post(`/api/platform/tenants/${a.tenantId}/admins`).send({ name: 'Otro', pin: '4321' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ADMIN_LIMIT_REACHED');
    expect(await prisma.profile.count({ where: { tenantId: a.tenantId } })).toBe(1);
  });

  it('platform: a Premium bar takes up to 3 administrators, counting the first one', async () => {
    await makePremium(a.tenantId);
    const platform = await platformAgent();
    expect((await platform.post(`/api/platform/tenants/${a.tenantId}/admins`).send({ name: 'Dos', pin: '1111' })).status).toBe(201);
    expect((await platform.post(`/api/platform/tenants/${a.tenantId}/admins`).send({ name: 'Tres', pin: '2222' })).status).toBe(201);
    const fourth = await platform.post(`/api/platform/tenants/${a.tenantId}/admins`).send({ name: 'Cuatro', pin: '3333' });
    expect(fourth.status).toBe(409);
    expect(fourth.body.code).toBe('ADMIN_LIMIT_REACHED');
  });

  it('platform: the tenant detail reports adminCount and maxAdmins', async () => {
    const platform = await platformAgent();
    const res = await platform.get(`/api/platform/tenants/${a.tenantId}`);
    expect(res.body.data.tenant).toMatchObject({ adminCount: 1, maxAdmins: 1 });
    await makePremium(a.tenantId);
    const premium = await platform.get(`/api/platform/tenants/${a.tenantId}`);
    expect(premium.body.data.tenant).toMatchObject({ adminCount: 1, maxAdmins: 3 });
  });

  it('bar: cannot create a user with the Administrador role at the cap, but other roles are unlimited', async () => {
    const agent = await loginOperator(app, a);
    const blocked = await agent
      .post('/api/profiles')
      .send({ name: 'Socio', roleId: a.roles['Administrador']!.id, pin: '4321' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('ADMIN_LIMIT_REACHED');

    for (const name of ['Uno', 'Dos', 'Tres']) {
      const ok = await agent.post('/api/profiles').send({ name, roleId: a.roles['Cajero']!.id, pin: '4321' });
      expect(ok.status).toBe(201);
    }
  });

  it('bar: cannot promote an existing user to Administrador at the cap, but can edit the current administrator', async () => {
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Cajero 1');
    const agent = await loginOperator(app, a);

    const promote = await agent.patch(`/api/profiles/${cashier.id}`).send({ roleId: a.roles['Administrador']!.id });
    expect(promote.status).toBe(409);
    expect(promote.body.code).toBe('ADMIN_LIMIT_REACHED');

    const rename = await agent.patch(`/api/profiles/${a.profileId}`).send({ name: 'Dueño' });
    expect(rename.status).toBe(200);
    const sameRole = await agent.patch(`/api/profiles/${a.profileId}`).send({ roleId: a.roles['Administrador']!.id });
    expect(sameRole.status).toBe(200);
  });

  it('bar: deactivating an administrator does not free the slot, demoting does', async () => {
    await makePremium(a.tenantId);
    const adminRoleId = a.roles['Administrador']!.id;
    const two = await createOperatorProfile(a.tenantId, adminRoleId, 'Admin 2');
    const three = await createOperatorProfile(a.tenantId, adminRoleId, 'Admin 3');
    const agent = await loginOperator(app, a);

    await agent.patch(`/api/profiles/${three.id}`).send({ isActive: false }).expect(200);
    const stillFull = await agent.post('/api/profiles').send({ name: 'Nuevo', roleId: adminRoleId, pin: '4321' });
    expect(stillFull.status).toBe(409);

    await agent.patch(`/api/profiles/${two.id}`).send({ roleId: a.roles['Cajero']!.id }).expect(200);
    const freed = await agent.post('/api/profiles').send({ name: 'Nuevo', roleId: adminRoleId, pin: '4321' });
    expect(freed.status).toBe(201);
  });
});
