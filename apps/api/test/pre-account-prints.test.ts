import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
  createOperatorProfile,
  createTable,
  createTenant,
  loginOperator,
  makePremium,
  openShiftFor,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';

const app = createApp();
let a: TenantFixture;
let b: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  await makePremium(a.tenantId);
  await makePremium(b.tenantId);
});

afterAll(async () => {
  await prisma.$disconnect();
});

type Agent = Awaited<ReturnType<typeof loginOperator>>;

/** Opens a table whose products cost $1.000 each; `send` confirms the items so the bill is final. */
async function openTable(agent: Agent, fixture: TenantFixture, name: string, units: number, send = true) {
  const table = await createTable(fixture.tenantId, name);
  const res = await agent
    .post(`/api/tables/${table.id}/open`)
    .send({ items: [{ productId: fixture.productId, quantity: units }] });
  expect(res.status).toBe(201);
  if (send) expect((await agent.post(`/api/tables/orders/${res.body.data.id}/send`)).status).toBe(200);
  return res.body.data as { id: number };
}

const printPreAccount = (agent: Agent, orderId: number, body: Record<string, unknown> = { paperWidthMm: 58 }) =>
  agent.post(`/api/tables/orders/${orderId}/pre-account-prints`).send(body);

describe('POST /api/tables/orders/:orderId/pre-account-prints', () => {
  it('records the print of a whole account with a snapshot of the total and who printed it', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 3);

    const res = await printPreAccount(agent, order.id, { paperWidthMm: 58 });
    expect(res.status).toBe(201);

    const rows = await prisma.preAccountPrint.findMany({ where: { orderId: order.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tenantId: a.tenantId,
      splitId: null,
      printedById: a.profileId,
      itemsCount: 1,
      paperWidthMm: 58,
    });
    expect(Number(rows[0]!.totalAmount)).toBe(3000);
  });

  it('a reprint is another row, and the total follows what the account is at that moment', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 2);
    await printPreAccount(agent, order.id, { paperWidthMm: 80 });
    expect((await agent.post(`/api/orders/${order.id}/items`).send({ items: [{ productId: a.productId, quantity: 1 }] })).status).toBe(201);
    await agent.post(`/api/tables/orders/${order.id}/send`);
    await printPreAccount(agent, order.id, { paperWidthMm: 80 });

    const rows = await prisma.preAccountPrint.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
    expect(rows.map((r) => Number(r.totalAmount))).toEqual([2000, 3000]);
  });

  it('rejects an account that still has unsent items', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 2, false);
    const res = await printPreAccount(agent, order.id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('HAS_DRAFT_ITEMS');
    expect(await prisma.preAccountPrint.count()).toBe(0);
  });

  it('rejects a paper width that is not 58 or 80', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 1);
    expect((await printPreAccount(agent, order.id, { paperWidthMm: 70 })).status).toBe(400);
    expect((await printPreAccount(agent, order.id, {})).status).toBe(400);
  });

  it('rejects an account that is already paid', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 1);
    await openShiftFor(a);
    const paid = await agent
      .post(`/api/tables/orders/${order.id}/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'card' });
    expect(paid.status).toBe(200);
    const res = await printPreAccount(agent, order.id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ORDER_NOT_OPEN');
  });

  it('a split account prints one pre-account per part and never the whole account', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 3);
    expect((await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 })).status).toBe(200);

    const whole = await printPreAccount(agent, order.id);
    expect(whole.status).toBe(409);
    expect(whole.body.code).toBe('SPLIT_PART_REQUIRED');

    const part = await printPreAccount(agent, order.id, { partNumber: 2, paperWidthMm: 80 });
    expect(part.status).toBe(201);
    const split = await prisma.orderSplit.findFirstOrThrow({ where: { orderId: order.id, partNumber: 2 } });
    const row = await prisma.preAccountPrint.findFirstOrThrow({ where: { orderId: order.id } });
    expect(row.splitId).toBe(split.id);
    expect(Number(row.totalAmount)).toBe(Number(split.amount));
    expect(row.paperWidthMm).toBe(80);

    expect((await printPreAccount(agent, order.id, { partNumber: 9, paperWidthMm: 58 })).status).toBe(404);
  });

  it('does not print a part that is already paid, nor a part of an account that is not split', async () => {
    const agent = await loginOperator(app, a);
    const order = await openTable(agent, a, 'Mesa 1', 2);
    const notSplit = await printPreAccount(agent, order.id, { partNumber: 1, paperWidthMm: 58 });
    expect(notSplit.status).toBe(409);
    expect(notSplit.body.code).toBe('ORDER_NOT_SPLIT');

    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    await openShiftFor(a);
    const paidPart = await agent
      .post(`/api/tables/orders/${order.id}/splits/1/charge`)
      .send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'card' });
    expect(paidPart.status).toBe(200);
    const res = await printPreAccount(agent, order.id, { partNumber: 1, paperWidthMm: 58 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SPLIT_PART_PAID');
  });

  it('a waiter can print it, a kitchen profile cannot, and another tenant never sees the order', async () => {
    const admin = await loginOperator(app, a);
    const order = await openTable(admin, a, 'Mesa 1', 1);

    const waiter = await createOperatorProfile(a.tenantId, a.roles['Mozo']!.id, 'Nico');
    expect((await printPreAccount(await loginOperator(app, { ...a, profileId: waiter.id }), order.id)).status).toBe(201);

    const cook = await createOperatorProfile(a.tenantId, a.roles['Cocina']!.id, 'Rami');
    expect((await printPreAccount(await loginOperator(app, { ...a, profileId: cook.id }), order.id)).status).toBe(403);

    expect((await printPreAccount(await loginOperator(app, b), order.id)).status).toBe(404);
  });
});
