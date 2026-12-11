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
    expect(attempts.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);

    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.lockedUntil).not.toBeNull();
    const delta = profile.lockedUntil!.getTime() - Date.now();
    expect(delta).toBeGreaterThan(5 * 60 * 1000 - 10_000);
    expect(delta).toBeLessThan(5 * 60 * 1000 + 10_000);

    const correct = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(correct.status).toBe(423);
  });
});

describe('PIN counter and lock window', () => {
  it('resets the failed counter after a correct PIN', async () => {
    const agent = await loginTenant(app, a.email);
    for (let i = 0; i < 2; i++) {
      await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
    }
    const ok = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(ok.status).toBe(200);
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.failedPinAttempts).toBe(0);
    expect(profile.lockedUntil).toBeNull();
  });

  it('clears an expired lock and lets the operator in', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { lockedUntil: new Date(Date.now() - 60_000), failedPinAttempts: 0 },
    });
    const ok = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(ok.status).toBe(200);
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.lockedUntil).toBeNull();
  });

  it('starts a fresh window after an expired lock', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { lockedUntil: new Date(Date.now() - 60_000), failedPinAttempts: 0 },
    });
    const bad = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
    expect(bad.status).toBe(401);
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.lockedUntil).toBeNull();
    expect(profile.failedPinAttempts).toBe(1);
  });
});

describe('S0 self-healing PIN state', () => {
  it('treats failed attempts at the limit with no lock as a fresh window (correct PIN)', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { failedPinAttempts: 5, lockedUntil: null },
    });
    const ok = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: PIN });
    expect(ok.status).toBe(200);
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.failedPinAttempts).toBe(0);
    expect(profile.lockedUntil).toBeNull();
  });

  it('treats failed attempts at the limit with no lock as a fresh window (wrong PIN)', async () => {
    const agent = await loginTenant(app, a.email);
    await prisma.profile.update({
      where: { id: a.profileId },
      data: { failedPinAttempts: 5, lockedUntil: null },
    });
    const bad = await agent.post('/api/profiles/pin-login').send({ profileId: a.profileId, pin: '9999' });
    expect(bad.status).toBe(401);
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: a.profileId } });
    expect(profile.failedPinAttempts).toBe(1);
    expect(profile.lockedUntil).toBeNull();
  });
});

describe('Session cookie parsing', () => {
  it('answers 401, not 500, to a malformed session cookie', async () => {
    const res = await request(app).get('/api/products').set('Cookie', 'tano_session=%E0%A4%A');
    expect(res.status).toBe(401);
  });
});
