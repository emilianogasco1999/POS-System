import { prisma } from '../infrastructure/database/prisma.client.js';
import { AppError } from '../presentation/middlewares/error-handler.js';

/**
 * Records that a pre-account ticket (the bill the customer reviews before paying) was printed.
 * Totals are a snapshot of this moment: a reprint after the account changed is another row, which is what
 * lets a supervisor spot a printed bill that never ended in a charge, or whose total moved afterwards.
 */
export async function recordPreAccountPrint(params: {
  tenantId: number;
  orderId: number;
  profileId: number | null;
  paperWidthMm: 58 | 80;
  partNumber?: number;
}): Promise<{ id: number; totalAmount: number }> {
  const { tenantId, orderId, profileId, paperWidthMm, partNumber } = params;
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenantId, OR: [{ tableId: { not: null } }, { accountName: { not: null } }] },
    select: {
      status: true,
      totalAmount: true,
      items: { select: { prepStatus: true } },
      splits: { select: { id: true, partNumber: true, amount: true, status: true } },
    },
  });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, 'La cuenta ya no está abierta', 'ORDER_NOT_OPEN');
  if (order.items.some((item) => item.prepStatus === 'draft')) {
    throw new AppError(409, 'Hay ítems sin enviar: confirmá el pedido antes de imprimir la cuenta', 'HAS_DRAFT_ITEMS');
  }

  let splitId: number | null = null;
  let total = Number(order.totalAmount);
  if (order.splits.length > 0) {
    if (partNumber === undefined) {
      throw new AppError(409, 'La cuenta está dividida: imprimí la pre-cuenta de cada parte', 'SPLIT_PART_REQUIRED');
    }
    const part = order.splits.find((s) => s.partNumber === partNumber);
    if (!part) throw new AppError(404, 'Part not found');
    if (part.status === 'paid') throw new AppError(409, 'Esa parte ya fue cobrada', 'SPLIT_PART_PAID');
    splitId = part.id;
    total = Number(part.amount);
  } else if (partNumber !== undefined) {
    throw new AppError(409, 'La cuenta no está dividida', 'ORDER_NOT_SPLIT');
  }

  const print = await prisma.preAccountPrint.create({
    data: { tenantId, orderId, splitId, printedById: profileId, totalAmount: total, itemsCount: order.items.length, paperWidthMm },
    select: { id: true },
  });
  return { id: print.id, totalAmount: total };
}
