import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginTenant, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('general API rate limit', () => {
  it('lets a device keep polling past the old 300 requests per IP, and still stops a runaway session', async () => {
    const device = await loginTenant(app, a.email);

    let firstLimited: number | null = null;
    for (let i = 1; i <= 1100 && firstLimited === null; i++) {
      const res = await device.get('/api/profiles');
      if (res.status === 429) firstLimited = i;
    }

    // The old cap was 300 per IP; polling (every 10 s on several screens) used it up in minutes.
    expect(firstLimited).not.toBeNull();
    expect(firstLimited).toBeGreaterThan(900);
  }, 120_000);
});

describe('platform rate limit', () => {
  it('does not share its counter with the public menu and the business login', async () => {
    const { default: request } = await import('supertest');

    // 310 reads of the public menu used to exhaust the single 300-per-IP counter shared with /api/platform.
    for (let i = 0; i < 310; i++) await request(app).get(`/api/public/menu/a`);

    const me = await request(app).get('/api/platform/auth/me');
    expect(me.status).toBe(401); // unauthenticated, but reached the route instead of a 429
  }, 60_000);
});
