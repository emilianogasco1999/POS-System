import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, loginTenant, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Session revalidation', () => {
  it('rejects the session of a cancelled business with 401 SESSION_REQUIRED', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { subscriptionStatus: 'cancelled' } });
    const res = await agent.get('/api/tenants/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Authentication required', code: 'SESSION_REQUIRED' });
  });

  it('rejects an operator whose profile became inactive with 401 OPERATOR_REQUIRED', async () => {
    const agent = await loginOperator(app, a);
    await prisma.profile.update({ where: { id: a.profileId }, data: { isActive: false } });
    const res = await agent.get('/api/products');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Operator PIN login required', code: 'OPERATOR_REQUIRED' });
  });

  it('rejects an operator whose profile is currently locked with 401 OPERATOR_REQUIRED', async () => {
    const agent = await loginOperator(app, a);
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { lockedUntil: new Date(Date.now() + 60_000) },
    });
    const res = await agent.get('/api/products');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('OPERATOR_REQUIRED');
  });

  it('answers a missing operator with code OPERATOR_REQUIRED', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.get('/api/products');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Operator PIN login required', code: 'OPERATOR_REQUIRED' });
  });

  it('answers a missing session with code SESSION_REQUIRED', async () => {
    const res = await (await import('supertest')).default(app).get('/api/tenants/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Authentication required', code: 'SESSION_REQUIRED' });
  });

  it('answers 401 and deletes an expired session', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await agent.get('/api/tenants/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_REQUIRED');
    expect(await prisma.session.count()).toBe(0);
  });
});
