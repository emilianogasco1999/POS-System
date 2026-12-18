/** Where a sale was made, to tell table service from counter, pickup, delivery and web orders. */
export const ORDER_ORIGINS = ['table', 'account', 'counter', 'pickup', 'delivery', 'web'] as const;
export type OrderOrigin = (typeof ORDER_ORIGINS)[number];

export const ORDER_ORIGIN_LABELS: Record<OrderOrigin, string> = {
  table: 'Mesa',
  account: 'Cuenta',
  counter: 'Mostrador',
  pickup: 'Retiro',
  delivery: 'Delivery',
  web: 'Web',
};

export interface OrderOriginInput {
  channel: 'pos' | 'web';
  fulfillment: 'pickup' | 'delivery' | null;
  tableId: number | null;
  accountName: string | null;
}

/**
 * The origin of an order, derived from what it already stores: web orders by their fulfillment,
 * table orders by their table, open tabs by their name, and everything else is a counter sale.
 */
export function orderOrigin(order: OrderOriginInput): OrderOrigin {
  if (order.channel === 'web') return order.fulfillment ?? 'web';
  if (order.tableId !== null) return 'table';
  if (order.accountName !== null) return 'account';
  return 'counter';
}
