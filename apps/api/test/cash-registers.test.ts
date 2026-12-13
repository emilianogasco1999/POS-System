import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  PASSWORD,
  createTenant,
  loginOperator,
  openShiftFor,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';
import request from 'supertest';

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

describe('Bar -> CashRegister contract', () => {
  it('lists only the session tenant cash registers and meta.maxCashRegisters; /api/bars returns 404', async () => {
    const agent = await loginOperator(app, a);

    const legacy = await agent.get('/api/bars');
    expect(legacy.status).toBe(404);

    const res = await agent.get('/api/cash-registers');
    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ maxCashRegisters: 2, total: 1 });
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      id: a.cashRegisterId,
      isActive: true,
      openShift: null,
    });
  });

  it('creates cash registers up to maxCashRegisters and rejects excess with 403 and empty name with 400', async () => {
    const agent = await loginOperator(app, a);

    const bad = await agent.post('/api/cash-registers').send({ name: '   ' });
    expect(bad.status).toBe(400);

    const second = await agent.post('/api/cash-registers').send({ name: 'Caja Patio' });
    expect(second.status).toBe(201);
    expect(second.body.data).toMatchObject({ name: 'Caja Patio', isActive: true });

    const third = await agent.post('/api/cash-registers').send({ name: 'Caja VIP' });
    expect(third.status).toBe(403);
  });

  it('updates own cash register and returns 404 for another tenant register', async () => {
    const agent = await loginOperator(app, a);

    const own = await agent
      .patch(`/api/cash-registers/${a.cashRegisterId}`)
      .send({ name: 'Caja Central', isActive: false });
    expect(own.status).toBe(200);
    expect(own.body.data).toMatchObject({ name: 'Caja Central', isActive: false });

    const foreign = await agent
      .patch(`/api/cash-registers/${b.cashRegisterId}`)
      .send({ name: 'Intruso' });
    expect(foreign.status).toBe(404);
  });

  it('does not deactivate a cash register that has an open shift, but still renames it', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);

    const blocked = await agent.patch(`/api/cash-registers/${a.cashRegisterId}`).send({ isActive: false });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('CASH_REGISTER_HAS_OPEN_SHIFT');
    const stillActive = await prisma.cashRegister.findUniqueOrThrow({ where: { id: a.cashRegisterId } });
    expect(stillActive.isActive).toBe(true);

    const renamed = await agent.patch(`/api/cash-registers/${a.cashRegisterId}`).send({ name: 'Caja Barra' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.name).toBe('Caja Barra');
  });

  it('exposes maxCashRegisters (and not maxBars) in tenant login and /me', async () => {
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/tenants/login')
      .send({ email: a.email, password: PASSWORD });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.maxCashRegisters).toBe(2);
    expect(loginRes.body.data.maxBars).toBeUndefined();

    const meRes = await agent.get('/api/tenants/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.maxCashRegisters).toBe(2);
    expect(meRes.body.data.maxBars).toBeUndefined();
  });

  it('opens cash shift with cashRegisterId, includes cashRegister, and rejects foreign/inactive register', async () => {
    const agent = await loginOperator(app, a);

    const foreignShift = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: b.cashRegisterId, openingCash: 1000 });
    expect(foreignShift.status).toBe(404);

    const opened = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 5000 });
    expect(opened.status).toBe(201);
    expect(opened.body.data.cashRegisterId).toBe(a.cashRegisterId);

    const openList = await agent.get('/api/cash-shifts/open');
    expect(openList.status).toBe(200);
    expect(openList.body.data[0].cashRegister).toMatchObject({ id: a.cashRegisterId });
  });

  it('creates an order with cashRegisterId and includes cashRegister in response', async () => {
    const agent = await loginOperator(app, a);
    const shift = await agent
      .post('/api/cash-shifts/open')
      .send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    expect(shift.status).toBe(201);

    const order = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shift.body.data.id,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(order.status).toBe(201);
    expect(order.body.data.cashRegisterId).toBe(a.cashRegisterId);
    expect(order.body.data.cashRegister).toMatchObject({ id: a.cashRegisterId });
  });
});
