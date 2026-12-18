import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { computePersonSplits, splitAmounts } from '../src/application/table-splits.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import {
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

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await makePremium(a.tenantId);
});

afterAll(async () => {
  await prisma.$disconnect();
});

type Agent = Awaited<ReturnType<typeof loginOperator>>;

/** Opens a table whose bill is `total` (products cost $1.000 each, so `total` must be a multiple of 1000). */
async function openTable(agent: Agent, name: string, units: number) {
  const table = await createTable(a.tenantId, name);
  const res = await agent.post(`/api/tables/${table.id}/open`).send({ items: [{ productId: a.productId, quantity: units }] });
  expect(res.status).toBe(201);
  await agent.post(`/api/tables/orders/${res.body.data.id}/send`);
  return { table, order: res.body.data as { id: number } };
}

const charge = (agent: Agent, orderId: number, part: number, body: Record<string, unknown>) =>
  agent.post(`/api/tables/orders/${orderId}/splits/${part}/charge`).send({ cashRegisterId: a.cashRegisterId, ...body });

describe('splitAmounts', () => {
  it('floors to cents and the last part absorbs the remainder', () => {
    expect(splitAmounts(30000, 3)).toEqual([10000, 10000, 10000]);
    expect(splitAmounts(10000, 3)).toEqual([3333.33, 3333.33, 3333.34]);
    for (const [total, parts] of [[1, 3], [99.99, 7], [12345.67, 20]] as const) {
      const sum = splitAmounts(total, parts).reduce((s, x) => s + Math.round(x * 100), 0);
      expect(sum).toBe(Math.round(total * 100));
    }
  });
});

describe('S2.2 split the bill', () => {
  it('a $30.000 bill split in 3 creates 3 parts of $10.000', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 1', 30);
    const res = await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 });
    expect(res.status).toBe(200);
    expect(res.body.data.splits.map((s: { partNumber: number; amount: string; status: string }) => [s.partNumber, Number(s.amount), s.status])).toEqual([
      [1, 10000, 'pending'],
      [2, 10000, 'pending'],
      [3, 10000, 'pending'],
    ]);
  });

  it('$10.000 in 3 gives 3333.33, 3333.33, 3333.34 and re-splitting replaces the parts', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 1', 10);
    const three = await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 });
    expect(three.body.data.splits.map((s: { amount: string }) => Number(s.amount))).toEqual([3333.33, 3333.33, 3333.34]);
    const two = await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    expect(two.body.data.splits).toHaveLength(2);
    expect(await prisma.orderSplit.count({ where: { orderId: order.id } })).toBe(2);
  });

  it('refuses adding items while the bill is split, leaving parts and total unchanged', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 1', 30);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 }).expect(200);

    const res = await agent
      .post(`/api/orders/${order.id}/items`)
      .send({ items: [{ productId: a.productId, quantity: 1 }] });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SPLIT_IN_PROGRESS');
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true, splits: true } });
    expect(Number(after.totalAmount)).toBe(30000);
    expect(after.items.reduce((n, i) => n + i.quantity, 0)).toBe(30);
    expect(after.splits).toHaveLength(3);
  });

  it('rejects parts outside 2..20 and an empty bill', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 1', 1);
    for (const parts of [1, 21, 2.5]) {
      expect((await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts })).status).toBe(400);
    }
    const empty = await createTable(a.tenantId, 'Mesa vacía');
    const emptyOrder = await agent.post(`/api/tables/${empty.id}/open`).send({});
    expect((await agent.post(`/api/tables/orders/${emptyOrder.body.data.id}/split`).send({ parts: 2 })).status).toBe(400);
  });

  it('undo removes the parts; it is refused once a part is paid', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 4);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    const undone = await agent.delete(`/api/tables/orders/${order.id}/split`);
    expect(undone.status).toBe(200);
    expect(undone.body.data.splits).toEqual([]);

    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    expect((await charge(agent, order.id, 1, { paymentMethod: 'cash' })).status).toBe(200);
    const blocked = await agent.delete(`/api/tables/orders/${order.id}/split`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('SPLIT_PARTS_PAID');
    expect((await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 4 })).status).toBe(409);
  });

  it('is refused while a QR attempt is pending; a split order cannot be charged whole or get a QR', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 2);
    await prisma.payment.create({
      data: { tenantId: a.tenantId, orderId: order.id, method: 'mp_qr', status: 'pending', amount: 2000, idempotencyKey: 'k1' },
    });
    const pending = await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    expect(pending.status).toBe(409);
    expect(pending.body.code).toBe('PAYMENT_IN_PROGRESS');
    await prisma.payment.updateMany({ where: { orderId: order.id }, data: { status: 'cancelled' } });

    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    const whole = await agent.post(`/api/tables/orders/${order.id}/charge`).send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'cash' });
    expect(whole.status).toBe(409);
    expect(whole.body.code).toBe('SPLIT_IN_PROGRESS');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('open');
  });
});

describe('S2.2 charge by part', () => {
  it('cash + card parts: the order is paid after the last part and the table is free', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const { table, order } = await openTable(agent, 'Mesa 1', 4);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });

    const first = await charge(agent, order.id, 1, { paymentMethod: 'cash', cashReceived: 5000 });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ status: 'open', cashShiftId: null, cashRegisterId: null });
    expect(first.body.data.splits[0]).toMatchObject({ status: 'paid', paymentMethod: 'cash', cashShiftId: shiftId, paidById: a.profileId });
    expect(first.body.data.splits[0].paidAt).toBeTruthy();
    const occupied = await agent.get('/api/tables');
    expect(occupied.body.data.tables.find((t: { id: number }) => t.id === table.id).status).toBe('occupied');

    const last = await charge(agent, order.id, 2, { paymentMethod: 'card' });
    expect(last.status).toBe(200);
    expect(last.body.data).toMatchObject({ status: 'paid', paymentMethod: 'card', cashShiftId: shiftId, cashRegisterId: a.cashRegisterId });

    const free = await agent.get('/api/tables');
    expect(free.body.data.tables.find((t: { id: number }) => t.id === table.id)).toMatchObject({ status: 'free', order: null });
  });

  it('the order method is the shared one when every part used the same method', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 2);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    await charge(agent, order.id, 1, { paymentMethod: 'transfer' });
    const last = await charge(agent, order.id, 2, { paymentMethod: 'transfer' });
    expect(last.body.data).toMatchObject({ status: 'paid', paymentMethod: 'transfer' });
  });

  it('applies the cash rule per part and needs an open shift', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 1', 4);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    const noShift = await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    expect(noShift.status).toBe(409);
    expect(noShift.body.code).toBe('NO_OPEN_SHIFT');

    await openShiftFor(a);
    expect((await charge(agent, order.id, 1, { paymentMethod: 'cash', cashReceived: 1999 })).status).toBe(400);
    expect((await charge(agent, order.id, 1, { paymentMethod: 'cash', cashReceived: 2000 })).status).toBe(200);
    expect((await charge(agent, order.id, 9, { paymentMethod: 'cash' })).status).toBe(404);
    expect((await agent.post(`/api/tables/orders/${order.id}/splits/2/charge`).send({ cashRegisterId: a.cashRegisterId, paymentMethod: 'mp_qr' })).status).toBe(400);
  });

  it('charging the same part twice: one wins, the other is 409', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 4);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });

    const [r1, r2] = await Promise.all([
      charge(agent, order.id, 1, { paymentMethod: 'cash' }),
      charge(agent, order.id, 1, { paymentMethod: 'card' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await prisma.orderSplit.count({ where: { orderId: order.id, status: 'paid' } })).toBe(1);
    const again = await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    expect(again.body.code).toBe('SPLIT_PART_PAID');
  });

  it('the last two parts charged concurrently pay the order exactly once', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 3);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 });
    await charge(agent, order.id, 1, { paymentMethod: 'cash' });

    const [r2, r3] = await Promise.all([
      charge(agent, order.id, 2, { paymentMethod: 'card' }),
      charge(agent, order.id, 3, { paymentMethod: 'transfer' }),
    ]);
    expect([r2.status, r3.status]).toEqual([200, 200]);
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { splits: true } });
    expect(paid.status).toBe('paid');
    expect(paid.splits.every((s) => s.status === 'paid')).toBe(true);
  });
});

describe('S2 void an open table without shift', () => {
  it('cancels an empty open table with no shift and frees it', async () => {
    const agent = await loginOperator(app, a);
    const table = await createTable(a.tenantId, 'Mesa 1');
    const opened = await agent.post(`/api/tables/${table.id}/open`).send({});
    const res = await agent.post(`/api/orders/${opened.body.data.id}/void`).send({ reason: 'Se fueron' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'cancelled', cancelReason: 'Se fueron' });
    const map = await agent.get('/api/tables');
    expect(map.body.data.tables[0]).toMatchObject({ status: 'free', order: null });
    // The table can be opened again.
    expect((await agent.post(`/api/tables/${table.id}/open`).send({})).status).toBe(201);
  });

  it('cancels an open account with items; counter orders without shift keep returning 409', async () => {
    const agent = await loginOperator(app, a);
    const account = await agent.post('/api/tables/accounts').send({ accountName: 'Juan', items: [{ productId: a.productId, quantity: 1 }] });
    expect((await agent.post(`/api/orders/${account.body.data.id}/void`).send({})).status).toBe(200);

    const counter = await prisma.order.create({
      data: { tenantId: a.tenantId, channel: 'pos', status: 'open', ticketNumber: 99, totalAmount: 0, createdById: a.profileId },
    });
    const res = await agent.post(`/api/orders/${counter.id}/void`).send({});
    expect(res.status).toBe(409);
  });

  it('refuses to cancel once a part is paid', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 2);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    const res = await agent.post(`/api/orders/${order.id}/void`).send({});
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SPLIT_PARTS_PAID');
  });
});

describe('S2 reports and shift cash count split bills by their parts', () => {
  it('daily report byPaymentMethod and shift expected cash use the paid parts', async () => {
    const agent = await loginOperator(app, a);
    const shiftId = await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 6);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 });
    await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    await charge(agent, order.id, 2, { paymentMethod: 'card' });
    await charge(agent, order.id, 3, { paymentMethod: 'cash' });

    // A normal cash sale next to it.
    const sale = await agent.post('/api/orders').send({
      cashRegisterId: a.cashRegisterId,
      cashShiftId: shiftId,
      paymentMethod: 'cash',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(sale.status).toBe(201);

    const report = await agent.get('/api/reports/daily');
    expect(report.status).toBe(200);
    expect(report.body.data.totalSales).toBe(7000);
    expect(report.body.data.ordersCount).toBe(2);
    expect(report.body.data.byPaymentMethod).toMatchObject({ cash: 5000, card: 2000, transfer: 0 });

    const summary = await agent.get(`/api/cash-shifts/${shiftId}/summary`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.expectedCash).toBe(5000);
  });

  it('a cash part is counted in the shift where it was collected', async () => {
    const agent = await loginOperator(app, a);
    const shiftA = await openShiftFor(a);
    const registerB = await prisma.cashRegister.create({ data: { tenantId: a.tenantId, name: 'Caja B' } });
    const shiftB = await openShiftFor(a, registerB.id);
    const { order } = await openTable(agent, 'Mesa 1', 2);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    await agent.post(`/api/tables/orders/${order.id}/splits/2/charge`).send({ cashRegisterId: registerB.id, paymentMethod: 'cash' });

    expect((await agent.get(`/api/cash-shifts/${shiftA}/summary`)).body.data.expectedCash).toBe(1000);
    expect((await agent.get(`/api/cash-shifts/${shiftB}/summary`)).body.data.expectedCash).toBe(1000);
  });
});

describe('S2 partially paid bills do not block the shift and are reported by part', () => {
  it('closing the shift works with a partly paid split; the last part attaches the order to its shift', async () => {
    const agent = await loginOperator(app, a);
    const shiftS = await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 2);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 2 });
    expect((await charge(agent, order.id, 1, { paymentMethod: 'cash' })).status).toBe(200);

    const summary = await agent.get(`/api/cash-shifts/${shiftS}/summary`);
    expect(summary.body.data.expectedCash).toBe(1000);
    const closed = await agent.post(`/api/cash-shifts/${shiftS}/close`).send({ declaredCash: 1000, pin: '1234' });
    expect(closed.status).toBe(200);
    expect(Number(closed.body.data.expectedCash)).toBe(1000);

    const shiftS2 = await openShiftFor(a);
    const last = await charge(agent, order.id, 2, { paymentMethod: 'cash' });
    expect(last.status).toBe(200);
    expect(last.body.data).toMatchObject({ status: 'paid', cashShiftId: shiftS2 });
    expect((await agent.get(`/api/cash-shifts/${shiftS2}/summary`)).body.data.expectedCash).toBe(1000);
    expect((await agent.get(`/api/cash-shifts/${shiftS}/summary`)).body.data.expectedCash).toBe(1000);
  });

  it('daily report counts paid parts while the order is open, and the order once when it is paid', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { order } = await openTable(agent, 'Mesa 1', 3);
    await agent.post(`/api/tables/orders/${order.id}/split`).send({ parts: 3 });

    await charge(agent, order.id, 1, { paymentMethod: 'cash' });
    let report = (await agent.get('/api/reports/daily')).body.data;
    expect(report.totalSales).toBe(1000);
    expect(report.byPaymentMethod.cash).toBe(1000);
    expect(report.ordersCount).toBe(0);

    await charge(agent, order.id, 2, { paymentMethod: 'card' });
    await charge(agent, order.id, 3, { paymentMethod: 'cash' });
    report = (await agent.get('/api/reports/daily')).body.data;
    expect(report.totalSales).toBe(3000);
    expect(report.ordersCount).toBe(1);
    expect(report.averageTicket).toBe(3000);
    expect(report.byPaymentMethod).toMatchObject({ cash: 2000, card: 1000 });
    expect(report.topProducts[0]).toMatchObject({ quantity: 3, revenue: 3000 });
  });
});

describe('computePersonSplits', () => {
  it('calculates exact amounts including partial quantities and preserves total cents', () => {
    const splits = computePersonSplits(
      [
        { id: 1, quantity: 3, subtotal: 100 },
        { id: 2, quantity: 1, subtotal: 500 },
      ],
      [
        { label: 'Persona 1', items: [{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }] },
        { label: 'Persona 2', items: [{ itemId: 1, quantity: 2 }] },
      ],
    );
    expect(splits).toEqual([
      {
        label: 'Persona 1',
        amount: 533.33,
        items: [{ orderItemId: 1, quantity: 1, shareDen: 1 }, { orderItemId: 2, quantity: 1, shareDen: 1 }],
      },
      {
        label: 'Persona 2',
        amount: 66.67,
        items: [{ orderItemId: 1, quantity: 2, shareDen: 1 }],
      },
    ]);
    expect(Math.round((splits[0]!.amount + splits[1]!.amount) * 100)).toBe(60000);
  });

  it('supports shared items (e.g. pizza / 2, coca / 2, beer for one) and thirds without cent drift', () => {
    // 1 pizza ($10000) shared in 2, 1 coca ($4000) shared in 2, 1 beer ($3000) for Persona 1
    const splits = computePersonSplits(
      [
        { id: 1, quantity: 1, subtotal: 10000 },
        { id: 2, quantity: 1, subtotal: 4000 },
        { id: 3, quantity: 1, subtotal: 3000 },
      ],
      [
        {
          label: 'Persona 1',
          items: [
            { itemId: 1, quantity: 1, shareDen: 2 },
            { itemId: 2, quantity: 1, shareDen: 2 },
            { itemId: 3, quantity: 1, shareDen: 1 },
          ],
        },
        {
          label: 'Persona 2',
          items: [
            { itemId: 1, quantity: 1, shareDen: 2 },
            { itemId: 2, quantity: 1, shareDen: 2 },
          ],
        },
      ],
    );
    expect(splits[0]!.amount).toBe(10000);
    expect(splits[1]!.amount).toBe(7000);

    // 1 item ($100) shared in 3 -> 33.33 + 33.33 + 33.34 = 100.00
    const thirds = computePersonSplits(
      [{ id: 1, quantity: 1, subtotal: 100 }],
      [
        { items: [{ itemId: 1, quantity: 1, shareDen: 3 }] },
        { items: [{ itemId: 1, quantity: 1, shareDen: 3 }] },
        { items: [{ itemId: 1, quantity: 1, shareDen: 3 }] },
      ],
    );
    expect(thirds.map((s) => s.amount)).toEqual([33.33, 33.33, 33.34]);
  });

  it('rejects unassigned or over-assigned items', () => {
    expect(() =>
      computePersonSplits(
        [{ id: 1, quantity: 3, subtotal: 3000 }],
        [
          { items: [{ itemId: 1, quantity: 1 }] },
          { items: [{ itemId: 1, quantity: 1 }] },
        ],
      ),
    ).toThrow(/sin asignar/i);

    expect(() =>
      computePersonSplits(
        [{ id: 1, quantity: 2, subtotal: 2000 }],
        [
          { items: [{ itemId: 1, quantity: 2 }] },
          { items: [{ itemId: 1, quantity: 1 }] },
        ],
      ),
    ).toThrow(/supera/i);
  });
});

describe('T-10 split the bill by person (by item)', () => {
  it('splits by person with partial quantities, charges each independently, and frees the table only when all are paid', async () => {
    const agent = await loginOperator(app, a);
    await openShiftFor(a);
    const { table, order } = await openTable(agent, 'Mesa 10', 3);
    const fullOrder = (await agent.get(`/api/tables/orders/${order.id}`)).body.data as {
      items: Array<{ id: number; quantity: number }>;
    };
    const itemId = fullOrder.items[0]!.id;

    const splitRes = await agent.post(`/api/tables/orders/${order.id}/split`).send({
      mode: 'by_person',
      people: [
        { label: 'Persona 1', items: [{ itemId, quantity: 1 }] },
        { label: 'Persona 2', items: [{ itemId, quantity: 2 }] },
      ],
    });
    expect(splitRes.status).toBe(200);
    expect(splitRes.body.data.splits).toHaveLength(2);
    expect(splitRes.body.data.splits[0]).toMatchObject({
      partNumber: 1,
      label: 'Persona 1',
      status: 'pending',
      items: [{ orderItemId: itemId, quantity: 1 }],
    });
    expect(Number(splitRes.body.data.splits[0].amount)).toBe(1000);
    expect(Number(splitRes.body.data.splits[1].amount)).toBe(2000);

    // Charge Persona 1 with cash -> table stays occupied
    const first = await charge(agent, order.id, 1, { paymentMethod: 'cash', cashReceived: 1000 });
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe('open');

    const mapAfterFirst = (await agent.get('/api/tables')).body.data as {
      tables: Array<{ id: number; status: string }>;
    };
    expect(mapAfterFirst.tables.find((t) => t.id === table.id)?.status).toBe('occupied');

    // Cannot undo or re-split once Persona 1 is paid
    expect((await agent.delete(`/api/tables/orders/${order.id}/split`)).status).toBe(409);

    // Charge Persona 2 with card -> order becomes paid and table becomes free
    const second = await charge(agent, order.id, 2, { paymentMethod: 'card' });
    expect(second.status).toBe(200);
    expect(second.body.data.status).toBe('paid');

    const mapAfterSecond = (await agent.get('/api/tables')).body.data as {
      tables: Array<{ id: number; status: string }>;
    };
    expect(mapAfterSecond.tables.find((t) => t.id === table.id)?.status).toBe('free');
  });

  it('rejects by-person split when items remain unassigned', async () => {
    const agent = await loginOperator(app, a);
    const { order } = await openTable(agent, 'Mesa 11', 3);
    const fullOrder = (await agent.get(`/api/tables/orders/${order.id}`)).body.data as {
      items: Array<{ id: number }>;
    };
    const itemId = fullOrder.items[0]!.id;

    const res = await agent.post(`/api/tables/orders/${order.id}/split`).send({
      mode: 'by_person',
      people: [
        { items: [{ itemId, quantity: 1 }] },
        { items: [{ itemId, quantity: 1 }] },
      ],
    });
    expect(res.status).toBe(400);
  });
});
