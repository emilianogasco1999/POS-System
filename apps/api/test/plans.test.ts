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

describe('HU-0.5 business plan', () => {
  it('new businesses start on the standard plan', async () => {
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    expect(tenant.plan).toBe('standard');
  });

  it('answers 403 when a standard business calls the tables API', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/tables');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_REQUIRED');
  });

  it('enables tables after the plan changes to premium, without logging in again', async () => {
    const agent = await loginOperator(app, a);
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { plan: 'premium' } });
    const res = await agent.get('/api/tables');
    expect(res.status).toBe(200);
  });

  it('exposes the current plan of the session business', async () => {
    const agent = await loginTenant(app, a.email);
    const before = await agent.get('/api/tenants/me');
    expect(before.status).toBe(200);
    expect(before.body.data).toMatchObject({ id: a.tenantId, plan: 'standard' });

    await prisma.tenant.update({ where: { id: a.tenantId }, data: { plan: 'premium' } });
    const after = await agent.get('/api/tenants/me');
    expect(after.body.data.plan).toBe('premium');
  });

  it('requires a session to read the current business', async () => {
    const { default: request } = await import('supertest');
    const res = await request(app).get('/api/tenants/me');
    expect(res.status).toBe(401);
  });

  it('answers 401 SESSION_REQUIRED when the session business no longer exists', async () => {
    const agent = await loginOperator(app, a);
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "public"."tenants" RESTART IDENTITY CASCADE');
    const res = await agent.get('/api/tables');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_REQUIRED');
  });
});
