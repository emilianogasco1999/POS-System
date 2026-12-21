import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, resetDatabase, type TenantFixture } from './helpers.js';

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

async function openAndClose(fixture: TenantFixture, agent: Awaited<ReturnType<typeof loginOperator>>) {
  const opened = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: fixture.cashRegisterId, openingCash: 0 });
  expect(opened.status).toBe(201);
  const closed = await agent.post(`/api/cash-shifts/${opened.body.data.id}/close`).send({ declaredCash: 0 });
  expect(closed.status).toBe(200);
  return opened.body.data as { id: number; shiftNumber: number };
}

describe('per-tenant cash shift number', () => {
  it('starts at 1 for every tenant and counts on, whatever other tenants did before', async () => {
    const agentA = await loginOperator(app, a);
    const agentB = await loginOperator(app, b);

    const a1 = await openAndClose(a, agentA);
    const a2 = await openAndClose(a, agentA);
    const b1 = await openAndClose(b, agentB);

    expect([a1.shiftNumber, a2.shiftNumber]).toEqual([1, 2]);
    // The row id is global, so tenant b's first shift has a higher id but still number 1.
    expect(b1.shiftNumber).toBe(1);
    expect(b1.id).toBeGreaterThan(a2.id);
  });

  it('exposes the number in the open list, the history, the summary and the register list', async () => {
    const agent = await loginOperator(app, a);
    const opened = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    const { id } = opened.body.data as { id: number };

    const open = await agent.get('/api/cash-shifts/open');
    expect(open.body.data[0]).toMatchObject({ id, shiftNumber: 1 });
    const history = await agent.get('/api/cash-shifts?status=all');
    expect(history.body.data[0]).toMatchObject({ id, shiftNumber: 1 });
    const summary = await agent.get(`/api/cash-shifts/${id}/summary`);
    expect(summary.body.data).toMatchObject({ id, shiftNumber: 1 });
    const registers = await agent.get('/api/cash-registers');
    expect(registers.body.data[0].openShift).toMatchObject({ id, shiftNumber: 1 });
  });

  it('gives distinct numbers when two registers open at the same time', async () => {
    const agent = await loginOperator(app, a);
    const second = await prisma.cashRegister.create({ data: { tenantId: a.tenantId, name: 'Caja 2' } });

    const [r1, r2] = await Promise.all([
      agent.post('/api/cash-shifts/open').send({ cashRegisterId: a.cashRegisterId, openingCash: 0 }),
      agent.post('/api/cash-shifts/open').send({ cashRegisterId: second.id, openingCash: 0 }),
    ]);

    expect([r1.status, r2.status]).toEqual([201, 201]);
    const numbers = [r1.body.data.shiftNumber, r2.body.data.shiftNumber].sort();
    expect(numbers).toEqual([1, 2]);
  });
});
