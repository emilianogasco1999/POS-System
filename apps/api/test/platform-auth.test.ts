import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, loginTenant, resetDatabase } from './helpers.js';

const app = createApp();
const ADMIN_EMAIL = 'root@tano.test';
const ADMIN_PASSWORD = 'superpass-123';

async function createAdmin(overrides: { email?: string; isActive?: boolean } = {}) {
  return (prisma as any).platformAdmin.create({
    data: {
      email: overrides.email ?? ADMIN_EMAIL,
      name: 'Root',
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
      isActive: overrides.isActive ?? true,
    },
  });
}

async function loginPlatform(email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post('/api/platform/auth/login').send({ email, password });
  return { agent, res };
}

function platformCookie(res: request.Response): string {
  const raw = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = raw.find((c) => c.startsWith('tano_platform='));
  if (!cookie) throw new Error('tano_platform cookie not set');
  return cookie;
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('S1 platform admin auth', () => {
  it('logs in, sets the tano_platform cookie and /me returns the admin', async () => {
    const admin = await createAdmin();
    const { agent, res } = await loginPlatform();
    expect(res.status).toBe(200);
    const cookie = platformCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(res.body.data).toEqual({ id: admin.id, name: 'Root', email: ADMIN_EMAIL });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    const me = await agent.get('/api/platform/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data).toEqual({ id: admin.id, name: 'Root', email: ADMIN_EMAIL });
  });

  it('rejects wrong password and unknown email with the same 401 message', async () => {
    await createAdmin();
    const wrong = await loginPlatform(ADMIN_EMAIL, 'not-the-password');
    const unknown = await loginPlatform('nobody@tano.test', ADMIN_PASSWORD);
    expect(wrong.res.status).toBe(401);
    expect(unknown.res.status).toBe(401);
    expect(wrong.res.body.error).toBe('Invalid email or password');
    expect(unknown.res.body.error).toBe('Invalid email or password');
    expect(wrong.res.headers['set-cookie']).toBeUndefined();
  });

  it('rejects an inactive admin at login and on an existing session', async () => {
    const admin = await createAdmin();
    const { agent } = await loginPlatform();
    await (prisma as any).platformAdmin.update({ where: { id: admin.id }, data: { isActive: false } });
    expect((await agent.get('/api/platform/auth/me')).status).toBe(401);
    expect((await loginPlatform()).res.status).toBe(401);
  });

  it('rejects an expired session', async () => {
    await createAdmin();
    const { agent } = await loginPlatform();
    await (prisma as any).platformSession.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await agent.get('/api/platform/auth/me')).status).toBe(401);
  });

  it('requires a session for /me', async () => {
    expect((await request(app).get('/api/platform/auth/me')).status).toBe(401);
  });

  it('logout invalidates the session', async () => {
    await createAdmin();
    const { agent, res } = await loginPlatform();
    const cookie = platformCookie(res).split(';')[0]!;
    const out = await agent.post('/api/platform/auth/logout');
    expect(out.status).toBe(200);
    expect((await agent.get('/api/platform/auth/me')).status).toBe(401);
    // The old token is dead server-side too, not only cleared in the browser.
    expect((await request(app).get('/api/platform/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect(await (prisma as any).platformSession.count()).toBe(0);
  });

  it('stores only the SHA-256 of the token', async () => {
    await createAdmin();
    const { res } = await loginPlatform();
    const token = decodeURIComponent(platformCookie(res).split(';')[0]!.slice('tano_platform='.length));
    const rows = await (prisma as any).platformSession.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(rows[0].tokenHash).not.toBe(token);
  });

  it('a business session cannot call /api/platform/auth/me', async () => {
    const t = await createTenant('a');
    const business = await loginOperator(app, t);
    expect((await business.get('/api/platform/auth/me')).status).toBe(401);
    const tenantOnly = await loginTenant(app, t.email);
    expect((await tenantOnly.get('/api/platform/auth/me')).status).toBe(401);
  });

  it('a platform session cannot call business routes', async () => {
    await createAdmin();
    const { agent } = await loginPlatform();
    expect((await agent.get('/api/orders')).status).toBe(401);
    expect((await agent.get('/api/profiles')).status).toBe(401);
  });

  it('validates the login body', async () => {
    const res = await request(app).post('/api/platform/auth/login').send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
  });
});
