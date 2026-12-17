import type { Prisma } from '@prisma/client';
import { normalizeItemNote } from '../domain/order.js';
import { AppError } from '../presentation/middlewares/error-handler.js';

/** Next correlative ticket number of the tenant (shared by POS and web orders). */
export async function nextTicketNumber(tx: Prisma.TransactionClient, tenantId: number): Promise<number> {
  const lastOrder = await tx.order.findFirst({
    where: { tenantId },
    orderBy: { ticketNumber: 'desc' },
    select: { ticketNumber: true },
  });
  return (lastOrder?.ticketNumber ?? 0) + 1;
}

/** True when the error is a unique-constraint conflict on the tenant's ticket number. */
export function isTicketNumberConflict(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || (err as { code?: string }).code !== 'P2002') return false;
  const target = (err as { meta?: { target?: unknown } }).meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((f) => f.includes('ticketNumber') || f.includes('ticket_number'));
}

/**
 * Prices the requested items from the tenant's available products and freezes
 * name and price snapshots. Throws 400 if a product is missing or paused.
 */
export async function buildOrderItems(
  tx: Prisma.TransactionClient,
  tenantId: number,
  items: Array<{ productId: number; quantity: number; note?: string | null }>,
  opts: {
    /** 'draft' holds the item back from the kitchen/bar until the waiter confirms the order. Default 'pending'. */
    prepStatus?: 'draft' | 'pending';
    /** The profile that loads the items; null for items nobody at the POS loaded (web orders). */
    addedById?: number | null;
  } = {},
) {
  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await tx.product.findMany({
    where: { tenantId, id: { in: productIds }, isAvailable: true },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const now = new Date();
  let totalAmount = 0;
  const data = items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new AppError(400, `Product #${item.productId} is unavailable or does not exist`);
    }
    const unitPrice = Number(product.price);
    const subtotal = unitPrice * item.quantity;
    totalAmount += subtotal;

    return {
      tenantId,
      productId: product.id,
      productNameSnapshot: product.name,
      unitPrice,
      quantity: item.quantity,
      subtotal,
      note: normalizeItemNote(item.note),
      // Snapshot of where the item is prepared, and its start in the kitchen/bar queue.
      station: product.station,
      prepStatus: opts.prepStatus ?? ('pending' as const),
      sentAt: now,
      addedById: opts.addedById ?? null,
    };
  });

  return { data, totalAmount };
}

/** True when the error is the partial unique index that allows one open order per table. */
export function isOpenTableConflict(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || (err as { code?: string }).code !== 'P2002') return false;
  const target = (err as { meta?: { target?: unknown } }).meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((f) => f.includes('orders_open_table_key') || f.includes('table_id') || f.includes('tableId'));
}
