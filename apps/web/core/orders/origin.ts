import { ORDER_ORIGIN_LABELS, orderOrigin, type OrderOrigin } from '@tano/shared';

export interface OriginFields {
  channel?: 'pos' | 'web';
  fulfillment?: 'pickup' | 'delivery' | null;
  tableId?: number | null;
  accountName?: string | null;
  table?: { name: string } | null;
}

/** Origin of an order loaded from the API, tolerating the optional fields of older payloads. */
export function originOf(order: OriginFields): OrderOrigin {
  return orderOrigin({
    channel: order.channel ?? 'pos',
    fulfillment: order.fulfillment ?? null,
    tableId: order.tableId ?? null,
    accountName: order.accountName ?? null,
  });
}

/** "Mesa 4", "Cuenta · Barra - Juan", "Delivery", "Mostrador"... */
export function originText(order: OriginFields): string {
  const origin = originOf(order);
  if (origin === 'table') return order.table?.name ?? ORDER_ORIGIN_LABELS.table;
  if (origin === 'account') return `${ORDER_ORIGIN_LABELS.account} · ${order.accountName}`;
  return ORDER_ORIGIN_LABELS[origin];
}
