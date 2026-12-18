import { describe, expect, it } from 'vitest';
import { ORDER_ORIGINS, orderOrigin } from '@tano/shared';
import { buildDailyReport } from '../src/domain/daily-report.js';

const base = { channel: 'pos' as const, fulfillment: null, tableId: null, accountName: null };

describe('orderOrigin: where a sale was made', () => {
  it('classifies every kind of sale', () => {
    expect(orderOrigin({ ...base, tableId: 4 })).toBe('table');
    expect(orderOrigin({ ...base, accountName: 'Barra - Juan' })).toBe('account');
    expect(orderOrigin(base)).toBe('counter');
    expect(orderOrigin({ ...base, channel: 'web', fulfillment: 'delivery' })).toBe('delivery');
    expect(orderOrigin({ ...base, channel: 'web', fulfillment: 'pickup' })).toBe('pickup');
    expect(orderOrigin({ ...base, channel: 'web' })).toBe('web');
  });

  it('web wins over a stray table, and a table wins over an account name', () => {
    expect(orderOrigin({ ...base, channel: 'web', fulfillment: 'pickup', tableId: 2 })).toBe('pickup');
    expect(orderOrigin({ ...base, tableId: 2, accountName: 'x' })).toBe('table');
  });

  it('lists the origins in display order', () => {
    expect(ORDER_ORIGINS).toEqual(['table', 'account', 'counter', 'pickup', 'delivery', 'web']);
  });
});

describe('daily report by origin', () => {
  const item = { productId: 1, productNameSnapshot: 'Birra', quantity: 1, subtotal: 100 };

  it('adds money and completed orders per origin; an order without origin counts as counter', () => {
    const report = buildDailyReport([
      { paymentMethod: 'cash', totalAmount: 1000, origin: 'table', items: [item] },
      { paymentMethod: 'card', totalAmount: 500, origin: 'table', items: [item] },
      { paymentMethod: 'cash', totalAmount: 300, origin: 'delivery', items: [item] },
      { paymentMethod: 'cash', totalAmount: 200, items: [item] },
    ]);
    expect(report.byOrigin.table).toEqual({ ordersCount: 2, total: 1500 });
    expect(report.byOrigin.delivery).toEqual({ ordersCount: 1, total: 300 });
    expect(report.byOrigin.counter).toEqual({ ordersCount: 1, total: 200 });
    expect(report.byOrigin.pickup).toEqual({ ordersCount: 0, total: 0 });
    expect(report.totalSales).toBe(2000);
  });

  it('split bills: parts add money, the order counts once when completed', () => {
    const report = buildDailyReport([
      {
        paymentMethod: 'cash',
        totalAmount: 1000,
        origin: 'table',
        splits: [{ paymentMethod: 'cash', amount: 500 }],
        completed: false,
        items: [item],
      },
    ]);
    expect(report.byOrigin.table).toEqual({ ordersCount: 0, total: 500 });
  });
});
