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
} from './qr-payments.js';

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
  items: { orderBy: { id: 'asc' } },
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

      const built = items.length > 0 ? await buildOrderItems(tx, tenantId, items) : { data: [], totalAmount: 0 };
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
  if (paymentMethod === 'cash' && cashReceived !== undefined && cashReceived < Number(order.totalAmount)) {
    throw new AppError(400, 'Cash received is lower than the order total');
  }

  // End any live QR first so the register can be (re)assigned and the buyer cannot pay it afterwards.
  await ensureNoPayableAttempts(tenantId, orderId);
  await assignRegisterToTableOrder(tenantId, orderId, cashRegisterId);
  const paid = await chargeOpenOrder({ tenantId, orderId, paymentMethod, cashReceived, channel: 'pos' });
  return prisma.order.findUniqueOrThrow({ where: { id: paid.id }, include: tableOrderInclude });
}
