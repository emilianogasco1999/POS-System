import { describe, expect, it } from 'vitest';
import { buildDailyReport } from '../src/domain/daily-report.js';

describe('daily report domain', () => {
  it('computes totals, average ticket, payment breakdown, and top 10 products', () => {
    const orders = [
      {
        paymentMethod: 'cash' as const,
        totalAmount: 3000,
        items: [
          { productId: 1, productNameSnapshot: 'Fernet', quantity: 2, subtotal: 2000 },
          { productId: 2, productNameSnapshot: 'Birra', quantity: 1, subtotal: 1000 },
        ],
      },
      {
        paymentMethod: 'qr' as const,
        totalAmount: 5000,
        items: [
          { productId: 1, productNameSnapshot: 'Fernet', quantity: 5, subtotal: 5000 },
        ],
      },
    ];

    const report = buildDailyReport(orders);
    expect(report.totalSales).toBe(8000);
    expect(report.ordersCount).toBe(2);
    expect(report.averageTicket).toBe(4000);
    expect(report.byPaymentMethod).toEqual({
      cash: 3000,
      transfer: 0,
      card: 0,
      qr: 5000,
      mp_qr: 0,
    });
    expect(report.topProducts[0]).toMatchObject({
      productId: 1,
      productName: 'Fernet',
      quantity: 7,
      revenue: 7000,
    });
  });

  it('caps topProducts at 10 items and returns 0 averageTicket when empty', () => {
    expect(buildDailyReport([]).averageTicket).toBe(0);

    const items = Array.from({ length: 12 }, (_, idx) => ({
      productId: idx + 1,
      productNameSnapshot: `Prod ${idx + 1}`,
      quantity: 12 - idx,
      subtotal: (12 - idx) * 100,
    }));
    const report = buildDailyReport([{ paymentMethod: 'card', totalAmount: 7800, items }]);
    expect(report.topProducts).toHaveLength(10);
    expect(report.topProducts[0]!.productId).toBe(1);
    expect(report.topProducts[9]!.productId).toBe(10);
  });

  it('counts a split order by its paid parts in the payment breakdown, totals stay per order', () => {
    const report = buildDailyReport([
      {
        paymentMethod: 'card',
        totalAmount: 10000,
        splits: [
          { paymentMethod: 'cash', amount: 3333.33 },
          { paymentMethod: 'cash', amount: 3333.33 },
          { paymentMethod: 'card', amount: 3333.34 },
        ],
        items: [{ productId: 1, productNameSnapshot: 'Fernet', quantity: 1, subtotal: 10000 }],
      },
      { paymentMethod: 'transfer', totalAmount: 500, items: [] },
    ]);
    expect(report.totalSales).toBe(10500);
    expect(report.ordersCount).toBe(2);
    expect(report.byPaymentMethod.cash).toBeCloseTo(6666.66, 2);
    expect(report.byPaymentMethod.card).toBeCloseTo(3333.34, 2);
    expect(report.byPaymentMethod.transfer).toBe(500);
  });
});
