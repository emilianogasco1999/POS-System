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

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HU-1.3 & HU-1.4 cash movements and blind shift close', () => {
  it('tracks cash movements, enforces reason, hides expected cash in blind close, and excludes voided orders', async () => {
    const adminAgent = await loginOperator(app, a);
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Cajero Turno', '2468');
    const manager = await createOperatorProfile(a.tenantId, a.roles['Encargado']!.id, 'Encargado Turno', '1357');

    // Open with $20,000; second open fails with 409
    const shiftRes = await adminAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 20000 });
    expect(shiftRes.status).toBe(201);
    const shiftId = shiftRes.body.data.id as number;

    const dup = await adminAgent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 1000 });
    expect(dup.status).toBe(409);

    // Paid cash sale ($2,000) + voided cash sale ($1,000 excluded)
    const sale1 = await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 2 }],
    });
    expect(sale1.status).toBe(201);

    const sale2 = await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    await adminAgent.post(`/api/orders/${sale2.body.data.id}/void`).send({ reason: 'Error' });

    // Movement without reason -> 400
    const badMov = await adminAgent
      .post(`/api/cash-shifts/${shiftId}/movements`)
      .send({ type: 'out', amount: 5000, reason: '   ' });
    expect(badMov.status).toBe(400);

    // Outflow of $5,000 with reason -> expected cash drops from 22,000 to 17,000
    const outMov = await adminAgent
      .post(`/api/cash-shifts/${shiftId}/movements`)
      .send({ type: 'out', amount: 5000, reason: 'Pago proveedor hielo' });
    expect(outMov.status).toBe(201);

    // Cajero (without cash.view_expected) gets blind summary
    const cashierAgent = await loginTenant(app, a.email);
    await cashierAgent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2468' });
    // A transfer sale of $3,000 is visible to the cashier, the cash sale is not
    await adminAgent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'transfer',
      items: [{ productId: a.productId, quantity: 3 }],
    });
    const blindSummary = await cashierAgent.get(`/api/cash-shifts/${shiftId}/summary`);
    expect(blindSummary.status).toBe(200);
    expect(blindSummary.body.data).toMatchObject({
      blindCount: true,
      expectedCash: null,
      cashSales: null,
      movementsIn: null,
      movementsOut: null,
      salesByMethod: { transfer: 3000 },
    });
    expect(blindSummary.body.data.salesByMethod).not.toHaveProperty('cash');

    // Encargado (with cash.view_expected) sees full summary
    const managerAgent = await loginTenant(app, a.email);
    await managerAgent.post('/api/profiles/pin-login').send({ profileId: manager.id, pin: '1357' });
    const fullSummary = await managerAgent.get(`/api/cash-shifts/${shiftId}/summary`);
    expect(fullSummary.status).toBe(200);
    expect(fullSummary.body.data).toMatchObject({
      blindCount: false,
      openingCash: 20000,
      cashSales: 2000,
      movementsIn: 0,
      movementsOut: 5000,
      expectedCash: 17000,
      salesByMethod: { cash: 2000, transfer: 3000 },
    });

    // Cashier closes declaring 16,500 -> difference -500
    const closed = await cashierAgent
      .post(`/api/cash-shifts/${shiftId}/close`)
      .send({ declaredCash: 16500 });
    expect(closed.status).toBe(200);
    expect(Number(closed.body.data.expectedCash)).toBe(17000);
    expect(Number(closed.body.data.declaredCash)).toBe(16500);
    expect(Number(closed.body.data.cashDifference)).toBe(-500);
    expect(closed.body.data.closedById).toBe(cashier.id);
  });

  it('stores an informational planned end when opening and rejects a past or distant one (400)', async () => {
    const agent = await loginOperator(app, a);
    const inFourHours = new Date(Date.now() + 4 * 3600_000);
    const opened = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0, plannedEndAt: inFourHours.toISOString() });
    expect(opened.status).toBe(201);
    expect(new Date(opened.body.data.plannedEndAt).getTime()).toBe(inFourHours.getTime());

    const list = await agent.get('/api/cash-registers');
    expect(new Date(list.body.data[0].openShift.plannedEndAt).getTime()).toBe(inFourHours.getTime());
    await agent.post(`/api/cash-shifts/${opened.body.data.id}/close`).send({ declaredCash: 0 }).expect(200);

    const past = await agent.post('/api/cash-shifts/open').send({
      cashRegisterId: a.cashRegisterId,
      openingCash: 0,
      plannedEndAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(past.status).toBe(400);
    const far = await agent.post('/api/cash-shifts/open').send({
      cashRegisterId: a.cashRegisterId,
      openingCash: 0,
      plannedEndAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });
    expect(far.status).toBe(400);
  });

  it('opens without a planned end (null) and is not closed by it passing', async () => {
    const agent = await loginOperator(app, a);
    const opened = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    expect(opened.status).toBe(201);
    expect(opened.body.data.plannedEndAt).toBeNull();
    const open = await agent.get('/api/cash-shifts/open');
    expect(open.body.data[0].status).toBe('open');
  });
});
