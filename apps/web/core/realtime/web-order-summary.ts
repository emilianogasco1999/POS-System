import { formatARS } from '@/lib/format';

/** What the alert, the bell and the SSE event all know about a new web order. */
export interface WebOrderSummary {
  id: number;
  ticketNumber: number;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  totalAmount: number;
}

const FULFILLMENT_LABEL = { pickup: 'Retiro', delivery: 'Delivery' } as const;

/** "Retiro · Ana Pérez · $ 2.000,00" */
export function describeWebOrder(order: WebOrderSummary): string {
  return [FULFILLMENT_LABEL[order.fulfillment ?? 'pickup'], order.customerName, formatARS(order.totalAmount)]
    .filter(Boolean)
    .join(' · ');
}

/** Normalizes both the SSE payload and a row of GET /api/web-orders (amounts may arrive as strings). */
export function toWebOrderSummary(raw: {
  id: number;
  ticketNumber: number;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  totalAmount: string | number;
}): WebOrderSummary {
  return {
    id: raw.id,
    ticketNumber: raw.ticketNumber,
    fulfillment: raw.fulfillment,
    customerName: raw.customerName,
    totalAmount: Number(raw.totalAmount),
  };
}
