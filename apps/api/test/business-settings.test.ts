import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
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

describe('business settings (slug and WhatsApp)', () => {
  it('requires a business session', async () => {
    const { default: request } = await import('supertest');
    const res = await request(app).get('/api/tenants/settings');
    expect(res.status).toBe(401);
  });

  it('requires an operator (PIN login)', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.get('/api/tenants/settings');
    expect(res.status).toBe(401);
  });

  it('forbids operators without settings.business (403 PERMISSION_REQUIRED)', async () => {
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Cajero Uno', '2468');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2468' }).expect(200);

    const get = await agent.get('/api/tenants/settings');
    expect(get.status).toBe(403);
    expect(get.body.code).toBe('PERMISSION_REQUIRED');
    const patch = await agent.patch('/api/tenants/settings').send({ slug: 'nuevo-slug' });
    expect(patch.status).toBe(403);
    expect(patch.body.code).toBe('PERMISSION_REQUIRED');
  });

  it('reads and updates the settings', async () => {
    const agent = await loginOperator(app, a);
    const before = await agent.get('/api/tenants/settings');
    expect(before.status).toBe(200);
    expect(before.body.data).toEqual({ slug: 'bar-a', whatsappNumber: null, businessName: 'Bar a' });

    const patch = await agent.patch('/api/tenants/settings').send({ slug: 'mi-bar', whatsappNumber: '5493815551234' });
    expect(patch.status).toBe(200);

    const after = await agent.get('/api/tenants/settings');
    expect(after.body.data).toEqual({ slug: 'mi-bar', whatsappNumber: '5493815551234', businessName: 'Bar a' });
  });

  it('allows clearing the WhatsApp number with null', async () => {
    const agent = await loginOperator(app, a);
    await agent.patch('/api/tenants/settings').send({ whatsappNumber: '5493815551234' }).expect(200);
    const res = await agent.patch('/api/tenants/settings').send({ whatsappNumber: null });
    expect(res.status).toBe(200);
    expect(res.body.data.whatsappNumber).toBeNull();
    expect(res.body.data.slug).toBe('bar-a');
  });

  it('rejects a slug already used by another business (409)', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.patch('/api/tenants/settings').send({ slug: 'bar-b' });
    expect(res.status).toBe(409);
  });

  it('accepts re-saving the own slug', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.patch('/api/tenants/settings').send({ slug: 'bar-a' });
    expect(res.status).toBe(200);
  });

  it.each(['AB', 'Bar Demo', 'bar_demo', 'bar/demo', 'a'.repeat(61), 'bár'])(
    'rejects invalid slug %s (400)',
    async (slug) => {
      const agent = await loginOperator(app, a);
      const res = await agent.patch('/api/tenants/settings').send({ slug });
      expect(res.status).toBe(400);
    },
  );

  it.each(['+5493815551234', '123', 'abc12345', '1'.repeat(16)])('rejects invalid WhatsApp %s (400)', async (n) => {
    const agent = await loginOperator(app, a);
    const res = await agent.patch('/api/tenants/settings').send({ whatsappNumber: n });
    expect(res.status).toBe(400);
  });

  it('the new slug serves the public menu', async () => {
    const agent = await loginOperator(app, a);
    await agent.patch('/api/tenants/settings').send({ slug: 'mi-bar' }).expect(200);
    const { default: request } = await import('supertest');
    expect((await request(app).get('/api/public/menu/mi-bar')).status).toBe(200);
    expect((await request(app).get('/api/public/menu/bar-a')).status).toBe(404);
  });
});
