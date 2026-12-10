import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginTenant, PIN, resetDatabase, type TenantFixture } from './helpers.js';
import request from 'supertest';

const app = createApp();
let a: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HU-0.2 PIN lockout under concurrency', () => {
  it('locks the profile when wrong PINs arrive at the same time', async () => {
    const agent = await loginTenant(app, a.email);
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () =>
        agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' }),
      ),
    );
    expect(attempts.every((r) => r.status === 401 || r.status === 423)).toBe(true);

    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.lockedUntil).not.toBeNull();

    const correct = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(correct.status).toBe(423);
  });
});

describe('Session cookie parsing', () => {
  it('answers 401, not 500, to a malformed session cookie', async () => {
    const res = await request(app).get('/api/products').set('Cookie', 'tano_session=%E0%A4%A');
    expect(res.status).toBe(401);
  });
});
