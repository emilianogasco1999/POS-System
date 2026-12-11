import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTenant,
  loginTenant,
  PASSWORD,
  PIN,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';

const app = createApp();
let a: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('authentication rate limits', () => {
  it('keeps wrong PINs on one device from blocking the business login and the other devices', async () => {
    const role = await prisma.role.findFirstOrThrow({ where: { tenantId: a.tenantId, name: 'Cajero' } });
    const other = await createOperatorProfile(a.tenantId, role.id, 'Otro cajero');

    const deviceA = await loginTenant(app, a.email);
    const deviceB = await loginTenant(app, a.email);

    // 16 failures on device A: the profile locks after 5 (423), the device hits its own cap after 15 (429).
    const statuses: number[] = [];
    for (let i = 0; i < 16; i++) {
      const res = await deviceA.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(5, 15).every((s) => s === 423)).toBe(true);
    expect(statuses[15]).toBe(429);

    const limited = await deviceA.post('/api/profiles/pin-login').send({ profileId: other.id, pin: PIN });
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');

    // Another device of the same bar (same IP) still logs its operator in.
    const onB = await deviceB.post('/api/profiles/pin-login').send({ profileId: other.id, pin: PIN });
    expect(onB.status).toBe(200);
    expect(onB.body.data.id).toBe(other.id);

    // The business login from the same IP is not blocked by the PIN failures.
    const businessLogin = await request(app).post('/api/tenants/login').send({ email: a.email, password: PASSWORD });
    expect(businessLogin.status).toBe(200);
  });
});
