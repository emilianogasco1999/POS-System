import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { PASSWORD, PIN, createTenant, loginOperator, loginTenant, resetDatabase, type TenantFixture } from './helpers.js';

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

describe('HU-0.1 business session', () => {
  it('rejects /api requests without a session with 401', async () => {
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(401);
  });

  it('ignores x-tenant-id without a session', async () => {
    const res = await request(app).get('/api/products').set('x-tenant-id', String(a.tenantId));
    expect(res.status).toBe(401);
  });

  it('sets an httpOnly session cookie on login', async () => {
    const res = await request(app).post('/api/tenants/login').send({ email: a.email, password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/tano_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('uses the session tenant and ignores another tenant in x-tenant-id', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/products').set('x-tenant-id', String(b.tenantId));
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { id: number }) => p.id)).toEqual([a.productId]);
  });

  it('returns the same generic error for an unknown email and a wrong password', async () => {
    const unknown = await request(app).post('/api/tenants/login').send({ email: 'nobody@tano.test', password: PASSWORD });
    const wrong = await request(app).post('/api/tenants/login').send({ email: a.email, password: 'wrong-pass' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('ends the session on logout', async () => {
    const agent = await loginTenant(app, a.email);
    expect((await agent.post('/api/tenants/logout')).status).toBe(204);
    expect((await agent.get('/api/profiles')).status).toBe(401);
  });

  it('lists only the session tenant profiles before the PIN login', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.get('/api/profiles');
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { id: number }) => p.id)).toEqual([a.profileId]);
  });
});

describe('HU-0.2 operator session with PIN', () => {
  it('requires the PIN login before operating', async () => {
    const agent = await loginTenant(app, a.email);
    expect((await agent.get('/api/products')).status).toBe(401);
  });

  it('rejects a profile from another tenant', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.post('/api/profiles/pin-login').send({ profileId: b.profileId, pin: PIN });
    expect(res.status).toBe(401);
  });

  it('rejects a wrong PIN', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
    expect(res.status).toBe(401);
  });

  it('locks the profile after 5 failed attempts in a row', async () => {
    const agent = await loginTenant(app, a.email);
    for (let i = 0; i < 5; i += 1) {
      await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
    }
    const res = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(res.status).toBe(423);
  });

  it('records the logged-in operator as the creator of a sale', async () => {
    const agent = await loginOperator(app, a);
    const shift = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    expect(shift.status).toBe(201);
    expect(shift.body.data.openedById).toBe(a.profileId);

    const order = await agent
      .post('/api/orders')
      .send({ cashRegisterId: a.cashRegisterId, cashShiftId: shift.body.data.id, paymentMethod: 'cash', items: [{ productId: a.productId, quantity: 1 }] });
    expect(order.status).toBe(201);

    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.body.data.id } });
    expect(saved.createdById).toBe(a.profileId);
  });

  it('returns to the profile picker on operator logout', async () => {
    const agent = await loginOperator(app, a);
    expect((await agent.post('/api/profiles/logout')).status).toBe(204);
    expect((await agent.get('/api/products')).status).toBe(401);
    expect((await agent.get('/api/profiles')).status).toBe(200);
  });
});
