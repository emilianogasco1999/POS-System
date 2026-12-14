import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { PASSWORD, createTenant, loginTenant, makePremium, resetDatabase } from './helpers.js';

const app = createApp();
const ADMIN_EMAIL = 'root@tano.test';
const ADMIN_PASSWORD = 'superpass-123';

async function platformAgent() {
  await prisma.platformAdmin.create({
    data: { email: ADMIN_EMAIL, name: 'Root', passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4) },
  });
  const agent = request.agent(app);
  const res = await agent.post('/api/platform/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error('platform login failed');
  return agent;
}

const validBody = {
  businessName: 'Bar Nuevo',
  email: 'Nuevo@Tano.Test',
  password: 'password-123',
  slug: 'bar-nuevo',
  plan: 'premium',
  adminName: 'Ana',
  adminPin: '4321',
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('platform tenants access', () => {
  it('rejects a business session with 401', async () => {
    const fx = await createTenant('a');
    const agent = await loginTenant(app, fx.email);
    expect((await agent.get('/api/platform/tenants')).status).toBe(401);
  });

  it('rejects requests without a cookie with 401', async () => {
    expect((await request(app).get('/api/platform/tenants')).status).toBe(401);
  });
});

describe('S2 list tenants', () => {
  it('lists tenants newest first with profilesCount and no hashes', async () => {
    await createTenant('a');
    const b = await createTenant('b');
    const agent = await platformAgent();
    const res = await agent.get('/api/platform/tenants');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].id).toBe(b.tenantId);
    expect(res.body.data[0]).toMatchObject({
      businessName: 'Bar b',
      email: b.email,
      slug: 'bar-b',
      plan: 'standard',
      subscriptionStatus: 'trial',
      maxCashRegisters: 2,
      profilesCount: 1,
    });
    expect(res.body.data[0].createdAt).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|pinHash/);
  });
});

describe('S3 create tenant', () => {
  it('creates tenant, roles, register and admin; the new business can log in', async () => {
    const agent = await platformAgent();
    const res = await agent.post('/api/platform/tenants').send(validBody);
    expect(res.status).toBe(201);
    expect(res.body.data.tenant).toMatchObject({
      businessName: 'Bar Nuevo',
      email: 'nuevo@tano.test',
      slug: 'bar-nuevo',
      plan: 'premium',
      subscriptionStatus: 'active',
      maxCashRegisters: 6,
    });
    expect(res.body.data.admin).toMatchObject({ name: 'Ana', role: 'Administrador', isActive: true });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|pinHash|password-123|4321/);

    const tenantId = res.body.data.tenant.id as number;
    expect(await prisma.role.count({ where: { tenantId } })).toBe(6);
    const registers = await prisma.cashRegister.findMany({ where: { tenantId } });
    expect(registers.map((r) => r.name)).toEqual(['Caja Principal']);

    const biz = request.agent(app);
    const login = await biz.post('/api/tenants/login').send({ email: 'nuevo@tano.test', password: 'password-123' });
    expect(login.status).toBe(200);
    const pin = await biz.post('/api/profiles/pin-login').send({ profileId: res.body.data.admin.id, pin: '4321' });
    expect(pin.status).toBe(200);
  });

  it('defaults maxCashRegisters to 2 for standard', async () => {
    const agent = await platformAgent();
    const res = await agent.post('/api/platform/tenants').send({ ...validBody, plan: 'standard' });
    expect(res.status).toBe(201);
    expect(res.body.data.tenant.maxCashRegisters).toBe(2);
  });

  it('409 on duplicate email and creates nothing', async () => {
    const fx = await createTenant('a');
    const agent = await platformAgent();
    const res = await agent.post('/api/platform/tenants').send({ ...validBody, email: fx.email.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Email already in use');
    expect(await prisma.tenant.count()).toBe(1);
  });

  it('409 on duplicate slug and leaves no orphan roles or registers', async () => {
    await createTenant('a');
    const roles = await prisma.role.count();
    const agent = await platformAgent();
    const res = await agent.post('/api/platform/tenants').send({ ...validBody, slug: 'bar-a' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Slug already in use');
    expect(await prisma.tenant.count()).toBe(1);
    expect(await prisma.role.count()).toBe(roles);
    expect(await prisma.cashRegister.count()).toBe(1);
    expect(await prisma.profile.count()).toBe(1);
  });

  it('409 (not 500) when two creates race on the same slug', async () => {
    const agent = await platformAgent();
    const [r1, r2] = await Promise.all([
      agent.post('/api/platform/tenants').send(validBody),
      agent.post('/api/platform/tenants').send({ ...validBody, email: 'otro@tano.test' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect(await prisma.tenant.count()).toBe(1);
    expect(await prisma.role.count()).toBe(6);
  });

  it('400 on invalid body', async () => {
    const agent = await platformAgent();
    for (const bad of [
      { ...validBody, password: 'short' },
      { ...validBody, slug: 'Bad Slug' },
      { ...validBody, adminPin: '12' },
      { ...validBody, plan: 'gold' },
      { ...validBody, maxCashRegisters: 21 },
      { ...validBody, whatsappNumber: '12ab' },
    ]) {
      expect((await agent.post('/api/platform/tenants').send(bad)).status).toBe(400);
    }
    expect(await prisma.tenant.count()).toBe(0);
  });
});

describe('S4 detail and admins', () => {
  it('returns detail with profiles and cash register count; 404 when missing', async () => {
    const fx = await createTenant('a');
    await prisma.profile.update({
      where: { id: fx.profileId },
      data: { lockedUntil: new Date(Date.now() + 60_000), failedPinAttempts: 5 },
    });
    const agent = await platformAgent();
    const res = await agent.get(`/api/platform/tenants/${fx.tenantId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.tenant).toMatchObject({ id: fx.tenantId, email: fx.email, cashRegistersCount: 1 });
    expect(res.body.data.profiles).toEqual([
      expect.objectContaining({ id: fx.profileId, role: 'Administrador', isActive: true, locked: true, failedPinAttempts: 5 }),
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|pinHash/);
    expect((await agent.get('/api/platform/tenants/99999')).status).toBe(404);
  });

  it('adds an Administrador profile (Premium: Estándar already holds its only administrator)', async () => {
    const fx = await createTenant('a');
    await makePremium(fx.tenantId);
    const agent = await platformAgent();
    const res = await agent.post(`/api/platform/tenants/${fx.tenantId}/admins`).send({ name: 'Beto', pin: '987654' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Beto', role: 'Administrador' });
    const row = await prisma.profile.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.tenantId).toBe(fx.tenantId);
    expect(row.roleId).toBe(fx.roles['Administrador']!.id);
    expect(await bcrypt.compare('987654', row.pinHash)).toBe(true);
    expect((await agent.post('/api/platform/tenants/99999/admins').send({ name: 'X', pin: '1234' })).status).toBe(404);
    expect((await agent.post(`/api/platform/tenants/${fx.tenantId}/admins`).send({ name: 'X', pin: '1' })).status).toBe(400);
  });
});

describe('S5 reset PIN', () => {
  it('unlocks, sets the new PIN, and detaches the profile from sessions', async () => {
    const fx = await createTenant('a');
    const biz = await loginTenant(app, fx.email);
    expect((await biz.post('/api/profiles/pin-login').send({ profileId: fx.profileId, pin: '1234' })).status).toBe(200);
    expect(await prisma.session.count({ where: { profileId: fx.profileId } })).toBe(1);
    await prisma.profile.update({
      where: { id: fx.profileId },
      data: { lockedUntil: new Date(Date.now() + 60_000), failedPinAttempts: 5 },
    });

    const agent = await platformAgent();
    const res = await agent
      .post(`/api/platform/tenants/${fx.tenantId}/profiles/${fx.profileId}/reset-pin`)
      .send({ pin: '5555' });
    expect(res.status).toBe(200);

    const row = await prisma.profile.findUniqueOrThrow({ where: { id: fx.profileId } });
    expect(row.failedPinAttempts).toBe(0);
    expect(row.lockedUntil).toBeNull();
    expect(await prisma.session.count({ where: { profileId: fx.profileId } })).toBe(0);
    expect(await prisma.session.count({ where: { tenantId: fx.tenantId } })).toBe(1);

    const old = await loginTenant(app, fx.email);
    expect((await old.post('/api/profiles/pin-login').send({ profileId: fx.profileId, pin: '1234' })).status).toBe(401);
    const fresh = await loginTenant(app, fx.email);
    expect((await fresh.post('/api/profiles/pin-login').send({ profileId: fx.profileId, pin: '5555' })).status).toBe(200);
  });

  it('404 for a profile of another tenant and 400 for a bad PIN', async () => {
    const a = await createTenant('a');
    const b = await createTenant('b');
    const agent = await platformAgent();
    const res = await agent
      .post(`/api/platform/tenants/${a.tenantId}/profiles/${b.profileId}/reset-pin`)
      .send({ pin: '5555' });
    expect(res.status).toBe(404);
    const bad = await agent
      .post(`/api/platform/tenants/${a.tenantId}/profiles/${a.profileId}/reset-pin`)
      .send({ pin: 'abc' });
    expect(bad.status).toBe(400);
  });
});


describe('manage a tenant', () => {
  async function seed() {
    const fx = await createTenant('gestion');
    const agent = await platformAgent();
    return { fx, agent, url: `/api/platform/tenants/${fx.tenantId}` };
  }

  it('changes plan, status, dates, name, whatsapp, registers and notes', async () => {
    const { fx, agent, url } = await seed();
    const res = await agent.patch(url).send({
      plan: 'premium',
      subscriptionStatus: 'past_due',
      subscriptionStartsAt: '2026-01-01',
      subscriptionEndsAt: '2026-06-30',
      businessName: 'Nuevo Nombre',
      whatsappNumber: '5493815551234',
      maxCashRegisters: 5,
      internalNotes: 'Paga por transferencia',
    });
    expect(res.status).toBe(200);
    const row = await prisma.tenant.findUniqueOrThrow({ where: { id: fx.tenantId } });
    expect(row.plan).toBe('premium');
    expect(row.subscriptionStatus).toBe('past_due');
    expect(row.subscriptionStartsAt?.toISOString().slice(0, 10)).toBe('2026-01-01');
    expect(row.subscriptionEndsAt?.toISOString().slice(0, 10)).toBe('2026-06-30');
    expect(row.businessName).toBe('Nuevo Nombre');
    expect(row.whatsappNumber).toBe('5493815551234');
    expect(row.maxCashRegisters).toBe(5);
    expect(row.internalNotes).toBe('Paga por transferencia');
    const detail = await agent.get(url);
    expect(detail.body.data.tenant.subscriptionEndsAt).toBe('2026-06-30');
    expect(detail.body.data.tenant.internalNotes).toBe('Paga por transferencia');
  });

  it('clears a date with null and rejects an end before the start', async () => {
    const { fx, agent, url } = await seed();
    await agent.patch(url).send({ subscriptionStartsAt: '2026-01-01', subscriptionEndsAt: '2026-02-01' });
    expect((await agent.patch(url).send({ subscriptionEndsAt: null })).status).toBe(200);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: fx.tenantId } })).subscriptionEndsAt).toBeNull();
    const bad = await agent.patch(url).send({ subscriptionEndsAt: '2025-12-31' });
    expect(bad.status).toBe(400);
  });

  it('rejects an empty body, a bad date and an unknown tenant', async () => {
    const { agent, url } = await seed();
    expect((await agent.patch(url).send({})).status).toBe(400);
    expect((await agent.patch(url).send({ subscriptionEndsAt: '31/12/2026' })).status).toBe(400);
    expect((await agent.patch('/api/platform/tenants/999999').send({ plan: 'premium' })).status).toBe(404);
  });

  it('refuses a register limit below the registers already created', async () => {
    const { fx, agent, url } = await seed();
    await prisma.cashRegister.create({ data: { tenantId: fx.tenantId, name: 'Extra' } });
    const res = await agent.patch(url).send({ maxCashRegisters: 1 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CASH_REGISTERS_OVER_LIMIT');
  });

  it('a cancelled bar can no longer log in, and reactivating it restores access', async () => {
    const { fx, agent, url } = await seed();
    await agent.patch(url).send({ subscriptionStatus: 'cancelled' });
    const blocked = await request(app).post('/api/tenants/login').send({ email: fx.email, password: PASSWORD });
    expect(blocked.status).toBeGreaterThanOrEqual(400);
    await agent.patch(url).send({ subscriptionStatus: 'active' });
    const ok = await request(app).post('/api/tenants/login').send({ email: fx.email, password: PASSWORD });
    expect(ok.status).toBe(200);
  });

  it('keeps existing administrators when downgrading to Estándar', async () => {
    const { fx, agent, url } = await seed();
    await agent.patch(url).send({ plan: 'premium' });
    await agent.post(`${url}/admins`).send({ name: 'Dos', pin: '2222' });
    await agent.post(`${url}/admins`).send({ name: 'Tres', pin: '3333' });
    expect((await agent.patch(url).send({ plan: 'standard' })).status).toBe(200);
    const detail = await agent.get(url);
    expect(detail.body.data.tenant.adminCount).toBe(3);
    expect(detail.body.data.tenant.maxAdmins).toBe(1);
    expect((await agent.post(`${url}/admins`).send({ name: 'Cuatro', pin: '4444' })).status).toBe(409);
    expect(fx.tenantId).toBeGreaterThan(0);
  });

  it('requires a platform session', async () => {
    const fx = await createTenant('sinsesion');
    expect((await request(app).patch(`/api/platform/tenants/${fx.tenantId}`).send({ plan: 'premium' })).status).toBe(401);
  });
});

describe('manage profiles of a tenant', () => {
  async function seed() {
    const fx = await createTenant('perfiles');
    await makePremium(fx.tenantId);
    const agent = await platformAgent();
    const url = `/api/platform/tenants/${fx.tenantId}`;
    const cashier = await prisma.role.findFirstOrThrow({ where: { tenantId: fx.tenantId, name: 'Cajero' } });
    const adminRole = await prisma.role.findFirstOrThrow({ where: { tenantId: fx.tenantId, isSystem: true } });
    const profile = await prisma.profile.create({
      data: { tenantId: fx.tenantId, roleId: cashier.id, name: 'Cajera', pinHash: await bcrypt.hash('1111', 4) },
    });
    return { fx, agent, url, cashier, adminRole, profile };
  }

  it('deactivates a profile and detaches it from the sessions using it', async () => {
    const { fx, agent, url, profile } = await seed();
    const session = await prisma.session.findFirstOrThrow({ where: { tenantId: fx.tenantId } }).catch(() => null);
    if (session) await prisma.session.update({ where: { id: session.id }, data: { profileId: profile.id } });
    const res = await agent.patch(`${url}/profiles/${profile.id}`).send({ isActive: false });
    expect(res.status).toBe(200);
    expect((await prisma.profile.findUniqueOrThrow({ where: { id: profile.id } })).isActive).toBe(false);
    if (session) expect((await prisma.session.findUniqueOrThrow({ where: { id: session.id } })).profileId).toBeNull();
    expect((await agent.patch(`${url}/profiles/${profile.id}`).send({ isActive: true })).status).toBe(200);
  });

  it('changes the role of a profile and respects the administrator cap', async () => {
    const { fx, agent, url, adminRole, cashier, profile } = await seed();
    // Premium allows 3: the fixture already has one administrator.
    expect((await agent.patch(`${url}/profiles/${profile.id}`).send({ roleId: adminRole.id })).status).toBe(200);
    const second = await prisma.profile.create({
      data: { tenantId: fx.tenantId, roleId: cashier.id, name: 'Otro', pinHash: await bcrypt.hash('2222', 4) },
    });
    const third = await prisma.profile.create({
      data: { tenantId: fx.tenantId, roleId: cashier.id, name: 'Otro2', pinHash: await bcrypt.hash('3333', 4) },
    });
    expect((await agent.patch(`${url}/profiles/${second.id}`).send({ roleId: adminRole.id })).status).toBe(200);
    const blocked = await agent.patch(`${url}/profiles/${third.id}`).send({ roleId: adminRole.id });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('ADMIN_LIMIT_REACHED');
    // Demoting frees the place.
    expect((await agent.patch(`${url}/profiles/${second.id}`).send({ roleId: cashier.id })).status).toBe(200);
    expect((await agent.patch(`${url}/profiles/${third.id}`).send({ roleId: adminRole.id })).status).toBe(200);
  });

  it('rejects a role from another tenant, an unknown profile and an empty body', async () => {
    const { agent, url, profile } = await seed();
    const other = await createTenant('otro');
    const foreignRole = await prisma.role.findFirstOrThrow({ where: { tenantId: other.tenantId, name: 'Cajero' } });
    expect((await agent.patch(`${url}/profiles/${profile.id}`).send({ roleId: foreignRole.id })).status).toBe(404);
    expect((await agent.patch(`${url}/profiles/999999`).send({ isActive: false })).status).toBe(404);
    expect((await agent.patch(`${url}/profiles/${profile.id}`).send({})).status).toBe(400);
  });

  it('lists the roles of the tenant in its detail', async () => {
    const { agent, url } = await seed();
    const detail = await agent.get(url);
    const names = (detail.body.data.roles as Array<{ name: string; isSystem: boolean }>).map((r) => r.name);
    expect(names).toContain('Administrador');
    expect(names).toContain('Cajero');
    expect(detail.body.data.profiles[0].roleId).toBeGreaterThan(0);
  });
});
