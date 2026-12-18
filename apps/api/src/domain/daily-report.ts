import { ORDER_ORIGINS, type OrderOrigin, type PaymentMethod } from '@tano/shared';

export interface ReportOrderItemInput {
  productId: number;
  productNameSnapshot: string;
  quantity: number;
  subtotal: number | string;
}

/** One paid part of a split bill. */
export interface ReportOrderSplitInput {
  paymentMethod: PaymentMethod | null;
  amount: number | string;
}

export interface ReportOrderInput {
  paymentMethod: PaymentMethod;
  totalAmount: number | string;
  /**
   * Paid parts of a split bill that fall in the report's day: when present, the sales total and the
   * payment method breakdown count them instead of the order total.
   */
  splits?: readonly ReportOrderSplitInput[];
  /**
   * Whether the order counts as a sale of the day (orders count, ticket average, top products).
   * Default true. A split bill counts once, on the day its last part is paid; its earlier parts
   * only add money to the totals.
   */
  completed?: boolean;
  /** Where it was sold; an order without one counts as a counter sale. */
  origin?: OrderOrigin;
  items: readonly ReportOrderItemInput[];
}

export interface TopProductEntry {
  productId: number;
  productName: string;
  quantity: number;
  revenue: number;
}

export interface DailyReportSummary {
  totalSales: number;
  ordersCount: number;
  averageTicket: number;
  byPaymentMethod: Record<PaymentMethod, number>;
  /** Money and completed orders per sale origin (every origin is present, zero when unused). */
  byOrigin: Record<OrderOrigin, { ordersCount: number; total: number }>;
  topProducts: TopProductEntry[];
}

/** Aggregates paid orders into daily sales KPIs, payment method totals, and top 10 products. */
export function buildDailyReport(orders: readonly ReportOrderInput[]): DailyReportSummary {
  const byPaymentMethod: Record<PaymentMethod, number> = {
    cash: 0,
    transfer: 0,
    card: 0,
    qr: 0,
    mp_qr: 0,
  };
  const byOrigin = Object.fromEntries(
    ORDER_ORIGINS.map((origin) => [origin, { ordersCount: 0, total: 0 }]),
  ) as DailyReportSummary['byOrigin'];
  const productMap = new Map<number, TopProductEntry>();

  let totalSales = 0;
  let ordersCount = 0;
  for (const order of orders) {
    const origin = byOrigin[order.origin ?? 'counter'];
    if (order.splits && order.splits.length > 0) {
      for (const part of order.splits) {
        totalSales += Number(part.amount);
        origin.total += Number(part.amount);
        if (part.paymentMethod) byPaymentMethod[part.paymentMethod] += Number(part.amount);
      }
    } else {
      const amount = Number(order.totalAmount);
      totalSales += amount;
      origin.total += amount;
      byPaymentMethod[order.paymentMethod] += amount;
    }

    if (order.completed === false) continue;
    ordersCount += 1;
    origin.ordersCount += 1;
    for (const item of order.items) {
      const existing = productMap.get(item.productId);
      const revenue = Number(item.subtotal);
      if (existing) {
        existing.quantity += item.quantity;
        existing.revenue += revenue;
      } else {
        productMap.set(item.productId, {
          productId: item.productId,
          productName: item.productNameSnapshot,
          quantity: item.quantity,
          revenue,
        });
      }
    }
  }

  const averageTicket = ordersCount > 0 ? Math.round((totalSales / ordersCount) * 100) / 100 : 0;
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 10);

  return {
    totalSales,
    ordersCount,
    averageTicket,
    byPaymentMethod,
    byOrigin,
    topProducts,
  };
}
