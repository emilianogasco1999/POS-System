import type { Prisma } from '@prisma/client';
import type { ManualPaymentMethod, SplitPersonInput } from '@tano/shared';
import { prisma } from '../infrastructure/database/prisma.client.js';
import { AppError } from '../presentation/middlewares/error-handler.js';
import {
  hasPendingAttempt,
  lockOrder,
  paymentInProgressError,
} from './qr-payments.js';
import { ensureNoDrafts, noOpenShiftError, tableOrderInclude, tableOrderScope } from './table-orders.js';

/** Re-exported so routes that change an order's items (POST /api/orders/:id/items) can refuse while split. */
export { ensureNoSplits, splitInProgressError } from './table-orders.js';

/**
 * Equal parts of a total, in cents: every part is floor(total / parts) and the last absorbs the
 * remainder, so the parts always add up to the total exactly. Returns amounts in currency units.
 */
export function splitAmounts(total: number, parts: number): number[] {
  const totalCents = Math.round(total * 100);
  const base = Math.floor(totalCents / parts);
  const amounts = Array.from({ length: parts }, () => base);
  amounts[parts - 1] = totalCents - base * (parts - 1);
  return amounts.map((cents) => cents / 100);
}

async function loadOpenTableOrder(tx: Prisma.TransactionClient, tenantId: number, orderId: number) {
  const order = await tx.order.findFirst({
    where: { id: orderId, tenantId, ...tableOrderScope },
    include: { splits: true, items: true },
  });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be split`);
  return order;
}

function partsPaidError(): AppError {
  return new AppError(409, 'Ya hay partes cobradas: no se puede cambiar la división', 'SPLIT_PARTS_PAID');
}

async function prepareResplit(tx: Prisma.TransactionClient, tenantId: number, orderId: number) {
  await lockOrder(tx, tenantId, orderId);
  const order = await loadOpenTableOrder(tx, tenantId, orderId);
  if (await hasPendingAttempt(tx, tenantId, orderId)) throw paymentInProgressError();
  if (order.splits.some((s) => s.status === 'paid')) throw partsPaidError();
  return order;
}

export interface OrderItemForSplit {
  id: number;
  quantity: number;
  subtotal: Prisma.Decimal | number | string;
}

export interface ComputedPersonSplit {
  label: string;
  amount: number;
  items: Array<{ orderItemId: number; quantity: number; shareDen: number }>;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function addFraction(aNum: number, aDen: number, bNum: number, bDen: number): [number, number] {
  const num = aNum * bDen + bNum * aDen;
  const den = aDen * bDen;
  const g = gcd(num, den);
  return [num / g, den / g];
}

/**
 * Validates that every item unit in the order is assigned exactly once across `people`
 * (supporting whole units and shared fractions `quantity / shareDen`),
 * and calculates each person's exact amount in currency units so the sum equals the order total.
 */
export function computePersonSplits(
  orderItems: readonly OrderItemForSplit[],
  people: readonly SplitPersonInput[],
): ComputedPersonSplit[] {
  if (orderItems.length === 0) {
    throw new AppError(400, 'No hay ítems en la cuenta para dividir');
  }

  const itemById = new Map(orderItems.map((item) => [item.id, item]));
  const assignedFractions = new Map<number, [number, number]>();
  const personCents = people.map(() => 0);

  // Track which people took units/fractions of each item so we can allocate item subtotal cents without rounding drift.
  const allocationsByItem = new Map<number, Array<{ personIndex: number; quantity: number; shareDen: number }>>();

  for (let pIdx = 0; pIdx < people.length; pIdx++) {
    const person = people[pIdx]!;
    const seenInPerson = new Set<number>();
    for (const entry of person.items) {
      if (!itemById.has(entry.itemId)) {
        throw new AppError(400, 'El ítem no pertenece a esta cuenta');
      }
      if (seenInPerson.has(entry.itemId)) {
        throw new AppError(400, 'Un ítem no puede repetirse dentro de la misma persona');
      }
      seenInPerson.add(entry.itemId);

      const shareDen = entry.shareDen ?? 1;
      const [curNum, curDen] = assignedFractions.get(entry.itemId) ?? [0, 1];
      assignedFractions.set(entry.itemId, addFraction(curNum, curDen, entry.quantity, shareDen));

      const list = allocationsByItem.get(entry.itemId) ?? [];
      list.push({ personIndex: pIdx, quantity: entry.quantity, shareDen });
      allocationsByItem.set(entry.itemId, list);
    }
  }

  for (const item of orderItems) {
    const [assignedNum, assignedDen] = assignedFractions.get(item.id) ?? [0, 1];
    const targetNum = item.quantity * assignedDen;
    if (assignedNum < targetNum) {
      throw new AppError(400, 'Quedan ítems sin asignar');
    }
    if (assignedNum > targetNum) {
      throw new AppError(400, 'La cantidad asignada supera la de la cuenta');
    }

    const totalItemCents = Math.round(Number(item.subtotal) * 100);
    const allocs = allocationsByItem.get(item.id) ?? [];
    let distributed = 0;
    for (let i = 0; i < allocs.length; i++) {
      const alloc = allocs[i]!;
      const share =
        i === allocs.length - 1
          ? totalItemCents - distributed
          : Math.floor((totalItemCents * alloc.quantity) / (item.quantity * alloc.shareDen));
      distributed += share;
      personCents[alloc.personIndex] = (personCents[alloc.personIndex] ?? 0) + share;
    }
  }

  return people.map((person, i) => {
    const cents = personCents[i] ?? 0;
    if (cents < 1) {
      throw new AppError(400, 'Cada persona debe tener un importe mayor a $0');
    }
    return {
      label: person.label?.trim() || `Persona ${i + 1}`,
      amount: cents / 100,
      items: person.items.map((it) => ({
        orderItemId: it.itemId,
        quantity: it.quantity,
        shareDen: it.shareDen ?? 1,
      })),
    };
  });
}

/** Splits an open table/account order into equal parts. Replaces the parts while none is paid. */
export async function splitTableOrder(params: { tenantId: number; orderId: number; parts: number }) {
  const { tenantId, orderId, parts } = params;
  return prisma.$transaction(async (tx) => {
    const order = await prepareResplit(tx, tenantId, orderId);

    const total = Number(order.totalAmount);
    const amounts = splitAmounts(total, parts);
    if (total <= 0 || amounts[0]! < 0.01) {
      throw new AppError(400, 'El total es demasiado chico para dividirlo en esa cantidad de partes');
    }

    await tx.orderSplit.deleteMany({ where: { orderId, tenantId } });
    await tx.orderSplit.createMany({
      data: amounts.map((amount, i) => ({ tenantId, orderId, partNumber: i + 1, amount })),
    });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

/** Splits an open table/account order by person, assigning specific items and partial quantities. */
export async function splitTableOrderByPerson(params: {
  tenantId: number;
  orderId: number;
  people: SplitPersonInput[];
}) {
  const { tenantId, orderId, people } = params;
  return prisma.$transaction(async (tx) => {
    const order = await prepareResplit(tx, tenantId, orderId);
    const computed = computePersonSplits(order.items, people);

    await tx.orderSplit.deleteMany({ where: { orderId, tenantId } });
    for (let i = 0; i < computed.length; i++) {
      const person = computed[i]!;
      await tx.orderSplit.create({
        data: {
          tenantId,
          orderId,
          partNumber: i + 1,
          label: person.label,
          amount: person.amount,
          items: {
            createMany: {
              data: person.items,
            },
          },
        },
      });
    }
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

/** Undoes the division while no part is paid. */
export async function undoTableSplit(tenantId: number, orderId: number) {
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, tenantId, orderId);
    const order = await loadOpenTableOrder(tx, tenantId, orderId);
    if (order.splits.some((s) => s.status === 'paid')) throw partsPaidError();
    await tx.orderSplit.deleteMany({ where: { orderId, tenantId } });
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}

/**
 * Charges one part of a split bill with a manual method. One transaction, under the register's
 * shift lock and then the order lock (same order as assigning a register): the part goes
 * pending -> paid conditionally, the order stays detached from any shift (so closing a shift is never blocked by a
 * partially paid bill) until the last paid part closes it and attaches it to that part's shift, so concurrent charges of the last parts pay it exactly once.
 */
export async function chargeSplitPart(params: {
  tenantId: number;
  profileId: number;
  orderId: number;
  partNumber: number;
  cashRegisterId: number;
  paymentMethod: ManualPaymentMethod;
  cashReceived?: number;
}) {
  const { tenantId, profileId, orderId, partNumber, cashRegisterId, paymentMethod, cashReceived } = params;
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
      select: { status: true },
    });
    if (!order) throw new AppError(404, 'Order not found');
    if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be charged`);
    if (await hasPendingAttempt(tx, tenantId, orderId)) throw paymentInProgressError();
    await ensureNoDrafts(tx, tenantId, orderId);

    const part = await tx.orderSplit.findUnique({ where: { orderId_partNumber: { orderId, partNumber } } });
    if (!part || part.tenantId !== tenantId) throw new AppError(404, 'Part not found');
    if (part.status === 'paid') throw new AppError(409, 'Esa parte ya está cobrada', 'SPLIT_PART_PAID');
    if (paymentMethod === 'cash' && cashReceived !== undefined && cashReceived < Number(part.amount)) {
      throw new AppError(400, 'Cash received is lower than the part amount');
    }

    const { count } = await tx.orderSplit.updateMany({
      where: { id: part.id, status: 'pending' },
      data: { status: 'paid', paymentMethod, paidAt: new Date(), cashShiftId: shift.id, paidById: profileId },
    });
    if (count === 0) throw new AppError(409, 'Esa parte ya está cobrada', 'SPLIT_PART_PAID');

    const pending = await tx.orderSplit.count({ where: { orderId, status: 'pending' } });
    if (pending === 0) {
      // Every part shares one method -> that method; mixed -> the method of the part that closed the bill.
      // Reports and cash use the parts themselves, so this field is only informational for split orders.
      const closed = await tx.order.updateMany({
        where: { id: orderId, tenantId, status: 'open' },
        data: { status: 'paid', paymentMethod, cashRegisterId, cashShiftId: shift.id },
      });
      if (closed.count === 0) throw new AppError(409, 'The order can no longer be charged');
    }
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: tableOrderInclude });
  });
}
