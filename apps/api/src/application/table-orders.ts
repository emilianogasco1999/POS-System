import type { Prisma } from '@prisma/client';
import type { ManualPaymentMethod, OpenOrderSummary } from '@tano/shared';
import { prisma } from '../infrastructure/database/prisma.client.js';
import { AppError } from '../presentation/middlewares/error-handler.js';
import { buildOrderItems, isOpenTableConflict, isTicketNumberConflict, nextTicketNumber } from './order-builder.js';
import {
  chargeOpenOrder,
  ensureNoPayableAttempts,
  hasPendingAttempt,
  lockOrder,
  paymentInProgressError,
  splitInProgressError,
} from './qr-payments.js';

export { splitInProgressError };

type Tx = Prisma.TransactionClient;

/** A table or named-account order: a POS order that belongs to a table or carries an account name. */
export const tableOrderScope = {
  channel: 'pos',
  OR: [{ tableId: { not: null } }, { accountName: { not: null } }],
} satisfies Prisma.OrderWhereInput;

export const tableOrderInclude = {
  table: { select: { id: true, name: true, area: true } },
  cashRegister: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  items: {
    orderBy: { id: 'asc' },
    include: {
      pickedUpBy: { select: { id: true, name: true } },
      deliveredBy: { select: { id: true, name: true } },
    },
  },
  splits: {
    orderBy: { partNumber: 'asc' },
    include: {
      items: {
        orderBy: { id: 'asc' },
        select: { orderItemId: true, quantity: true, shareDen: true },
      },
    },
  },
} satisfies Prisma.OrderInclude;

export type OrderItemInput = { productId: number; quantity: number; note?: string | null };

/** Open-order summary shown on a table tile or a named account. Counts are in units (quantities). */
export function summarizeOrder(order: {
  id: number;
  ticketNumber: number;
  accountName: string | null;
  totalAmount: Prisma.Decimal;
  createdAt: Date;
  items: Array<{ quantity: number; prepStatus: string }>;
}): OpenOrderSummary {
  return {
    id: order.id,
    ticketNumber: order.ticketNumber,
    accountName: order.accountName,
    total: Number(order.totalAmount),
    itemsCount: order.items.reduce((sum, i) => sum + i.quantity, 0),
    openedAt: order.createdAt.toISOString(),
    readyCount: order.items.filter((i) => i.prepStatus === 'ready').reduce((sum, i) => sum + i.quantity, 0),
  };
}

/**
 * Throws 409 SPLIT_IN_PROGRESS when the order already has split parts. Call it inside the order
 * row lock (lockOrder) of any flow that changes the order total: adding items, moving items, charging whole.
 */
export async function ensureNoSplits(tx: Tx, tenantId: number, orderId: number): Promise<void> {
  if ((await tx.orderSplit.count({ where: { tenantId, orderId } })) > 0) throw splitInProgressError();
}

export function tableOccupiedError(): AppError {
  return new AppError(409, 'La mesa ya está ocupada', 'TABLE_OCCUPIED');
}

/**
 * Opens a table (tableId) or a named account (accountName) as an `open` POS order with no register
 * or shift. Serialized per table with a row lock, backed by the partial unique index
 * orders_open_table_key; ticket-number collisions between concurrent opens retry the transaction.
 */
export async function openTableOrder(params: {
  tenantId: number;
  profileId: number;
  tableId?: number;
  accountName?: string;
  items: OrderItemInput[];
}) {
  const { tenantId, profileId, tableId, accountName, items } = params;

  const run = () =>
    prisma.$transaction(async (tx) => {
      if (tableId !== undefined) {
        const locked = await tx.$queryRaw<Array<{ id: number; is_active: boolean }>>`
          SELECT id, is_active FROM tables WHERE id = ${tableId} AND tenant_id = ${tenantId} FOR UPDATE`;
        const table = locked[0];
        if (!table) throw new AppError(404, 'Table not found');
        if (!table.is_active) throw new AppError(409, 'La mesa está desactivada', 'TABLE_INACTIVE');
        const taken = await tx.order.findFirst({
          where: { tenantId, tableId, status: 'open' },
          select: { id: true },
        });
        if (taken) throw tableOccupiedError();
      }

      // Table and account items wait as drafts until the waiter confirms the order.
      const built =
        items.length > 0
          ? await buildOrderItems(tx, tenantId, items, { prepStatus: 'draft', addedById: profileId })
          : { data: [], totalAmount: 0 };
      const ticketNumber = await nextTicketNumber(tx, tenantId);
      return tx.order.create({
        data: {
          tenantId,
          channel: 'pos',
          status: 'open',
          createdById: profileId,
          ticketNumber,
          totalAmount: built.totalAmount,
          tableId: tableId ?? null,
          accountName: tableId === undefined ? (accountName ?? null) : null,
          items: { create: built.data },
        },
        include: tableOrderInclude,
      });
    });

  const MAX_ATTEMPTS = 5;
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (isOpenTableConflict(err)) throw tableOccupiedError();
      if (!isTicketNumberConflict(err)) throw err;
      if (attempt >= MAX_ATTEMPTS) {
        throw new AppError(503, 'Could not open the order right now. Please try again.', 'ORDER_RETRY');
      }
      await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 80));
    }
  }
}

export function unsentItemsError(): AppError {
  return new AppError(409, 'Hay ítems sin confirmar: confirmá el pedido antes de cobrar', 'UNSENT_ITEMS');
}

/** Throws 409 UNSENT_ITEMS while the order still has draft items: they would be paid without ever being prepared. */
export async function ensureNoDrafts(tx: Tx, tenantId: number, orderId: number): Promise<void> {
  if ((await tx.orderItem.count({ where: { tenantId, orderId, prepStatus: 'draft' } })) > 0) throw unsentItemsError();
}

export function noOpenShiftError(): AppError {
  return new AppError(409, 'Esta caja no tiene un turno abierto', 'NO_OPEN_SHIFT');
}

/**
 * Binds an open table/account order to a cash register and its open shift. The shift row is locked
 * FOR UPDATE (like accepting a web order), so assigning and closing the same shift serialize.
 * Re-assigning to a different register while a QR attempt is pending is refused.
 */
export async function assignRegisterToTableOrder(tenantId: number, orderId: number, cashRegisterId: number) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM cash_shifts
      WHERE tenant_id = ${tenantId} AND cash_register_id = ${cashRegisterId} AND status = 'open'
      FOR UPDATE`;
    const shift = locked[0];
    if (!shift) throw noOpenShiftError();

    await lockOrder(tx, tenantId, orderId);
    const order = await tx.order.findFirst({
      where: { id: orderId, tenantId, ...tableOrderScope },
      select: { status: true, cashRegisterId: true },
    });
    if (!order) throw new AppError(404, 'Order not found');
    if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be charged`);
    await ensureNoDrafts(tx, tenantId, orderId);
    if (order.cashRegisterId !== cashRegisterId && (await hasPendingAttempt(tx, tenantId, orderId))) {
      throw paymentInProgressError();
    }

    await tx.order.update({ where: { id: orderId }, data: { cashRegisterId, cashShiftId: shift.id } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

/** Charges a table/account order: registers it in the register's open shift, then reuses chargeOpenOrder. */
export async function chargeTableOrder(params: {
  tenantId: number;
  orderId: number;
  cashRegisterId: number;
  paymentMethod: ManualPaymentMethod;
  cashReceived?: number;
}) {
  const { tenantId, orderId, cashRegisterId, paymentMethod, cashReceived } = params;
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenantId, ...tableOrderScope },
    select: { status: true, totalAmount: true },
  });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be charged`);
  if ((await prisma.orderSplit.count({ where: { tenantId, orderId } })) > 0) throw splitInProgressError();
  if ((await prisma.orderItem.count({ where: { tenantId, orderId, prepStatus: 'draft' } })) > 0) throw unsentItemsError();
  if (paymentMethod === 'cash' && cashReceived !== undefined && cashReceived < Number(order.totalAmount)) {
    throw new AppError(400, 'Cash received is lower than the order total');
  }

  // End any live QR first so the register can be (re)assigned and the buyer cannot pay it afterwards.
  await ensureNoPayableAttempts(tenantId, orderId);
  await assignRegisterToTableOrder(tenantId, orderId, cashRegisterId);
  const paid = await chargeOpenOrder({ tenantId, orderId, paymentMethod, cashReceived, channel: 'pos' });
  return prisma.order.findUniqueOrThrow({ where: { id: paid.id }, include: tableOrderInclude });
}


export type MoveItemsParams = {
  tenantId: number;
  profileId: number;
  sourceOrderId: number;
  /** A table: its open order is the target, or the table is opened when it is free. */
  targetTableId?: number;
  targetOrderId?: number;
  items: Array<{ itemId: number; quantity: number }>;
};

/**
 * Moves whole lines, or part of a line's quantity, from one open table/account order to another
 * (or to a free table, which is opened). A partial move splits the line: the moved part keeps the
 * snapshots, note, station and prep state. Both orders are locked lower id first, so two crossed
 * moves cannot deadlock; the table row (when given) is always locked before the orders.
 */
export async function moveTableItems(params: MoveItemsParams) {
  const { tenantId, profileId, sourceOrderId, targetTableId, targetOrderId, items } = params;

  const run = () =>
    prisma.$transaction(async (tx) => {
      let targetId = targetOrderId ?? null;
      let freeTableId: number | null = null;
      if (targetTableId !== undefined) {
        const locked = await tx.$queryRaw<Array<{ id: number; is_active: boolean }>>`
          SELECT id, is_active FROM tables WHERE id = ${targetTableId} AND tenant_id = ${tenantId} FOR UPDATE`;
        const table = locked[0];
        if (!table) throw new AppError(404, 'Table not found');
        const open = await tx.order.findFirst({
          where: { tenantId, tableId: targetTableId, status: 'open' },
          select: { id: true },
        });
        if (open) targetId = open.id;
        else if (!table.is_active) throw new AppError(409, 'La mesa está desactivada', 'TABLE_INACTIVE');
        else freeTableId = targetTableId;
      }
      if (targetId === sourceOrderId) throw new AppError(400, 'El destino es la misma cuenta');

      const lockIds = [sourceOrderId, ...(targetId !== null ? [targetId] : [])].sort((x, y) => x - y);
      for (const id of lockIds) await lockOrder(tx, tenantId, id);

      const source = await tx.order.findFirst({
        where: { id: sourceOrderId, tenantId, ...tableOrderScope },
        include: { items: true },
      });
      if (!source) throw new AppError(404, 'Order not found');
      if (source.status !== 'open') throw new AppError(409, `Order is ${source.status} and cannot be modified`);

      let target: { id: number } | null = null;
      if (targetId !== null) {
        const found = await tx.order.findFirst({ where: { id: targetId, tenantId, ...tableOrderScope } });
        if (!found) throw new AppError(404, 'Target order not found');
        if (found.status !== 'open') throw new AppError(409, `Target order is ${found.status} and cannot receive items`);
        if (targetTableId !== undefined && found.tableId !== targetTableId) {
          throw new AppError(409, 'La mesa cambió mientras se movían los ítems');
        }
        target = found;
      }
      for (const id of [sourceOrderId, ...(target ? [target.id] : [])]) {
        if (await hasPendingAttempt(tx, tenantId, id)) throw paymentInProgressError();
        await ensureNoSplits(tx, tenantId, id);
      }

      const byId = new Map(source.items.map((i) => [i.id, i]));
      for (const req of items) {
        const line = byId.get(req.itemId);
        if (!line) throw new AppError(404, `Item ${req.itemId} not found in the order`);
        if (req.quantity > line.quantity) {
          throw new AppError(400, `No se pueden mover ${req.quantity} unidades de "${line.productNameSnapshot}"`);
        }
      }

      if (!target) {
        const ticketNumber = await nextTicketNumber(tx, tenantId);
        target = await tx.order.create({
          data: {
            tenantId,
            channel: 'pos',
            status: 'open',
            createdById: profileId,
            ticketNumber,
            totalAmount: 0,
            tableId: freeTableId,
          },
          select: { id: true },
        });
      }
      const destinationId = target.id;

      for (const req of items) {
        const line = byId.get(req.itemId)!;
        if (req.quantity === line.quantity) {
          await tx.orderItem.update({ where: { id: line.id }, data: { orderId: destinationId } });
          continue;
        }
        await tx.orderItem.update({
          where: { id: line.id },
          data: {
            quantity: line.quantity - req.quantity,
            subtotal: line.unitPrice.mul(line.quantity - req.quantity),
          },
        });
        await tx.orderItem.create({
          data: {
            tenantId,
            orderId: destinationId,
            productId: line.productId,
            productNameSnapshot: line.productNameSnapshot,
            unitPrice: line.unitPrice,
            quantity: req.quantity,
            subtotal: line.unitPrice.mul(req.quantity),
            note: line.note,
            station: line.station,
            prepStatus: line.prepStatus,
            addedById: line.addedById,
            pickedUpById: line.pickedUpById,
            deliveredById: line.deliveredById,
            sentAt: line.sentAt,
            readyAt: line.readyAt,
            pickedUpAt: line.pickedUpAt,
            deliveredAt: line.deliveredAt,
          },
        });
      }

      for (const id of [sourceOrderId, destinationId]) {
        const sum = await tx.orderItem.aggregate({ where: { orderId: id }, _sum: { subtotal: true } });
        await tx.order.update({ where: { id }, data: { totalAmount: sum._sum.subtotal ?? 0 } });
      }

      // A source left with no items would keep its table occupied for nothing: release it.
      const sourceEmptied = await deleteOrderIfEmpty(tx, tenantId, sourceOrderId);
      return {
        source: sourceEmptied
          ? null
          : await tx.order.findUniqueOrThrow({ where: { id: sourceOrderId }, include: tableOrderInclude }),
        target: await tx.order.findUniqueOrThrow({ where: { id: destinationId }, include: tableOrderInclude }),
      };
    });

  const MAX_ATTEMPTS = 5;
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (isOpenTableConflict(err)) throw tableOccupiedError();
      if (!isTicketNumberConflict(err)) throw err;
      if (attempt >= MAX_ATTEMPTS) {
        throw new AppError(503, 'Could not move the items right now. Please try again.', 'ORDER_RETRY');
      }
      await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 80));
    }
  }
}


/**
 * Releases an open table/account order that has no items left, which frees its table. The empty order is
 * deleted; when it has payment attempt rows (even cancelled ones) it cannot be deleted, so it is cancelled
 * instead. Returns true when the order was released.
 */
export async function deleteOrderIfEmpty(tx: Tx, tenantId: number, orderId: number): Promise<boolean> {
  if ((await tx.orderItem.count({ where: { tenantId, orderId } })) > 0) return false;
  const where = { id: orderId, tenantId, status: 'open' as const, ...tableOrderScope };
  if ((await tx.payment.count({ where: { tenantId, orderId } })) > 0) {
    await tx.order.updateMany({
      where,
      data: { status: 'cancelled', cancelledAt: new Date(), cancelReason: 'Ítems movidos a otra cuenta' },
    });
  } else {
    await tx.order.deleteMany({ where });
  }
  return true;
}

async function recomputeTotal(tx: Tx, orderId: number): Promise<void> {
  const sum = await tx.orderItem.aggregate({ where: { orderId }, _sum: { subtotal: true } });
  await tx.order.update({ where: { id: orderId }, data: { totalAmount: sum._sum.subtotal ?? 0 } });
}

/** Locks an open table/account order that can still be edited (no split, no QR on screen). */
async function lockEditableOrder(tx: Tx, tenantId: number, orderId: number): Promise<void> {
  await lockOrder(tx, tenantId, orderId);
  const order = await tx.order.findFirst({ where: { id: orderId, tenantId, ...tableOrderScope }, select: { status: true } });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be modified`);
  if (await hasPendingAttempt(tx, tenantId, orderId)) throw paymentInProgressError();
  await ensureNoSplits(tx, tenantId, orderId);
}

/** The waiter confirms the order: every draft becomes pending and reaches the kitchen/bar. */
export async function sendTableOrder(tenantId: number, orderId: number) {
  return prisma.$transaction(async (tx) => {
    await lockEditableOrder(tx, tenantId, orderId);
    const { count } = await tx.orderItem.updateMany({
      where: { tenantId, orderId, prepStatus: 'draft' },
      data: { prepStatus: 'pending', sentAt: new Date() },
    });
    if (count === 0) throw new AppError(409, 'No hay ítems sin enviar', 'NOTHING_TO_SEND');
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

function itemNotDraftError(): AppError {
  return new AppError(409, 'El ítem ya fue enviado y no se puede modificar', 'ITEM_NOT_DRAFT');
}

async function findDraftItem(tx: Tx, tenantId: number, orderId: number, itemId: number) {
  const item = await tx.orderItem.findFirst({ where: { id: itemId, orderId, tenantId } });
  if (!item) throw new AppError(404, 'Item not found');
  if (item.prepStatus !== 'draft') throw itemNotDraftError();
  return item;
}

/** Changes the quantity of an unsent item and recomputes the order total. */
export async function updateDraftItemQuantity(tenantId: number, orderId: number, itemId: number, quantity: number) {
  return prisma.$transaction(async (tx) => {
    await lockEditableOrder(tx, tenantId, orderId);
    const item = await findDraftItem(tx, tenantId, orderId, itemId);
    await tx.orderItem.update({ where: { id: item.id }, data: { quantity, subtotal: item.unitPrice.mul(quantity) } });
    await recomputeTotal(tx, orderId);
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

/** Removes an unsent item. When it was the last one the empty order is deleted too and null is returned. */
export async function removeDraftItem(tenantId: number, orderId: number, itemId: number) {
  return prisma.$transaction(async (tx) => {
    await lockEditableOrder(tx, tenantId, orderId);
    const item = await findDraftItem(tx, tenantId, orderId, itemId);
    await tx.orderItem.delete({ where: { id: item.id } });
    if (await deleteOrderIfEmpty(tx, tenantId, orderId)) return null;
    await recomputeTotal(tx, orderId);
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}
