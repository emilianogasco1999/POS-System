import type { PaymentMethod } from '@tano/shared';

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
  /** Paid parts of a split bill: when present, the payment method breakdown counts them instead of the order. */
  splits?: readonly ReportOrderSplitInput[];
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
  const productMap = new Map<number, TopProductEntry>();

  let totalSales = 0;
  for (const order of orders) {
    const amount = Number(order.totalAmount);
    totalSales += amount;
    if (order.splits && order.splits.length > 0) {
      for (const part of order.splits) {
        if (part.paymentMethod) byPaymentMethod[part.paymentMethod] += Number(part.amount);
      }
    } else {
      byPaymentMethod[order.paymentMethod] += amount;
    }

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

  const ordersCount = orders.length;
  const averageTicket = ordersCount > 0 ? Math.round((totalSales / ordersCount) * 100) / 100 : 0;
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 10);

  return {
    totalSales,
    ordersCount,
    averageTicket,
    byPaymentMethod,
    topProducts,
  };
}
