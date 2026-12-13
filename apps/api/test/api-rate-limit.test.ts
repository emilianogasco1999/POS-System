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
