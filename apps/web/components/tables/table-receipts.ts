import type { PaymentMethod } from '@tano/shared';
import type {
  PrintableOrder,
  ReceiptKind,
  ReceiptPart,
} from '@/features/orders/presentation/components/thermal-receipt';
import { formatFrac } from './split-bill-dialog';
import type { TableOrder, TableOrderItem } from './tables-api';

/** Everything the ticket needs, so the same job can be previewed, printed and reprinted. */
export interface ReceiptJob {
  kind: ReceiptKind;
  order: PrintableOrder;
  part?: ReceiptPart;
  cashReceived?: number;
  issuedAt: string;
}

function unitPrice(item: TableOrderItem): number {
  if (item.unitPrice !== undefined) return Number(item.unitPrice);
  return item.quantity > 0 ? Number(item.subtotal) / item.quantity : 0;
}

function baseOrder(order: TableOrder, cashierName: string | undefined): Omit<PrintableOrder, 'items' | 'totalAmount' | 'paymentMethod'> {
  return {
    id: order.id,
    ticketNumber: order.ticketNumber,
    status: order.status,
    createdAt: order.createdAt,
    table: order.table ? { name: order.table.name } : null,
    accountName: order.accountName,
    tableId: order.table?.id ?? null,
    ...(order.cashRegister ? { cashRegister: { name: order.cashRegister.name } } : {}),
    ...(cashierName ? { createdBy: { name: cashierName } } : {}),
  };
}

function wholeItems(order: TableOrder): PrintableOrder['items'] {
  return order.items.map((item) => ({
    id: item.id,
    productNameSnapshot: item.productNameSnapshot,
    unitPrice: unitPrice(item),
    quantity: item.quantity,
    subtotal: item.subtotal,
    note: item.note,
  }));
}

/** Ticket for the whole account of a table or named account. */
export function accountReceipt(
  order: TableOrder,
  opts: { kind: ReceiptKind; method?: PaymentMethod; cashReceived?: number; cashierName?: string },
): ReceiptJob {
  return {
    kind: opts.kind,
    cashReceived: opts.cashReceived,
    issuedAt: new Date().toISOString(),
    order: {
      ...baseOrder(order, opts.cashierName),
      totalAmount: order.totalAmount,
      paymentMethod: opts.method ?? 'cash',
      items: wholeItems(order),
    },
  };
}

/**
 * Ticket for one part of a split bill. Equal parts show the whole account as detail and the part amount as
 * total; parts by person list their own items. The total is always the amount stored for the part, so cents
 * rounded between people never make the lines and the total disagree.
 */
export function partReceipt(
  order: TableOrder,
  partNumber: number,
  opts: { kind: ReceiptKind; method?: PaymentMethod; cashReceived?: number; cashierName?: string },
): ReceiptJob | null {
  const part = order.splits.find((s) => s.partNumber === partNumber);
  if (!part) return null;
  const label = part.label || `Parte ${part.partNumber}`;
  const byId = new Map(order.items.map((item) => [item.id, item]));
  const personItems = part.items ?? [];

  const items: PrintableOrder['items'] =
    personItems.length > 0
      ? personItems.flatMap((si) => {
          const item = byId.get(si.orderItemId);
          if (!item) return [];
          const den = si.shareDen ?? 1;
          return [
            {
              id: item.id,
              productNameSnapshot: item.productNameSnapshot,
              unitPrice: unitPrice(item),
              quantity: si.quantity,
              quantityLabel: formatFrac(si.quantity, den),
              // A shared fraction has no exact price of its own; only whole units show an amount.
              subtotal: den === 1 ? unitPrice(item) * si.quantity : null,
              note: item.note,
            },
          ];
        })
      : wholeItems(order);

  return {
    kind: opts.kind,
    cashReceived: opts.cashReceived,
    issuedAt: new Date().toISOString(),
    part: {
      label,
      partNumber: part.partNumber,
      totalParts: order.splits.length,
      ...(personItems.length === 0 ? { accountTotal: Number(order.totalAmount) } : {}),
    },
    order: {
      ...baseOrder(order, opts.cashierName),
      totalAmount: part.amount,
      paymentMethod: opts.method ?? part.paymentMethod ?? 'cash',
      items,
    },
  };
}
