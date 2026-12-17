import type { Prisma } from '@prisma/client';
import type { KdsBoard, KdsTicket, ProductStation } from '@tano/shared';
import { prisma } from '../infrastructure/database/prisma.client.js';
import { AppError } from '../presentation/middlewares/error-handler.js';
import { notifyItemsReady } from './item-events.js';

const RECENTLY_READY_LIMIT = 10;

/** Orders whose items can be prepared: not cancelled, and not a web order still waiting to be accepted. */
const preparableOrder = {
  status: { not: 'cancelled' },
  NOT: { channel: 'web', status: 'pending' },
} satisfies Prisma.OrderWhereInput;

type OrderLabelSource = {
  ticketNumber: number;
  accountName: string | null;
  customerName: string | null;
  table: { name: string } | null;
};

export function orderLabel(order: OrderLabelSource): string {
  return order.table?.name ?? order.accountName ?? order.customerName ?? `Mostrador #${order.ticketNumber}`;
}

const orderLabelSelect = {
  ticketNumber: true,
  accountName: true,
  customerName: true,
  channel: true,
  createdAt: true,
  table: { select: { name: true } },
} satisfies Prisma.OrderSelect;

/** Pending comandas of a station, grouped by order, oldest first, plus the last items marked ready. */
export async function getStationBoard(tenantId: number, station: ProductStation, now = new Date()): Promise<KdsBoard> {
  const [pending, ready] = await Promise.all([
    prisma.orderItem.findMany({
      where: { tenantId, station, prepStatus: 'pending', order: preparableOrder },
      select: {
        id: true,
        orderId: true,
        productNameSnapshot: true,
        quantity: true,
        note: true,
        sentAt: true,
        order: { select: orderLabelSelect },
      },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.orderItem.findMany({
      where: { tenantId, station, prepStatus: 'ready', order: preparableOrder },
      select: {
        id: true,
        orderId: true,
        productNameSnapshot: true,
        quantity: true,
        readyAt: true,
        order: { select: orderLabelSelect },
      },
      orderBy: [{ readyAt: 'desc' }, { id: 'desc' }],
      take: RECENTLY_READY_LIMIT,
    }),
  ]);

  const tickets = new Map<number, KdsTicket>();
  for (const item of pending) {
    let ticket = tickets.get(item.orderId);
    if (!ticket) {
      ticket = {
        orderId: item.orderId,
        ticketNumber: item.order.ticketNumber,
        label: orderLabel(item.order),
        channel: item.order.channel,
        createdAt: item.order.createdAt.toISOString(),
        // Items arrive oldest first, so the first one seen is the oldest.
        oldestSentAt: item.sentAt.toISOString(),
        waitingMinutes: Math.max(0, Math.floor((now.getTime() - item.sentAt.getTime()) / 60_000)),
        items: [],
      };
      tickets.set(item.orderId, ticket);
    }
    ticket.items.push({
      id: item.id,
      productName: item.productNameSnapshot,
      quantity: item.quantity,
      note: item.note,
      sentAt: item.sentAt.toISOString(),
    });
  }

  return {
    station,
    tickets: [...tickets.values()],
    recentlyReady: ready.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      ticketNumber: item.order.ticketNumber,
      label: orderLabel(item.order),
      productName: item.productNameSnapshot,
      quantity: item.quantity,
      readyAt: (item.readyAt ?? now).toISOString(),
    })),
  };
}

/** Finds an item of the tenant (404 otherwise). */
export async function findTenantItem(tenantId: number, itemId: number) {
  const item = await prisma.orderItem.findFirst({
    where: { id: itemId, tenantId },
    select: { id: true, station: true, prepStatus: true },
  });
  if (!item) throw new AppError(404, 'Item not found');
  return item;
}

/** Conditional pending -> ready: only one of two concurrent taps wins, the other gets 409. */
export async function markItemReady(tenantId: number, itemId: number): Promise<void> {
  const { count } = await prisma.orderItem.updateMany({
    where: { id: itemId, tenantId, prepStatus: 'pending' },
    data: { prepStatus: 'ready', readyAt: new Date() },
  });
  if (count === 0) throw new AppError(409, 'El ítem ya no está pendiente', 'ITEM_NOT_PENDING');
  notifyItemsReady({ tenantId, itemIds: [itemId] });
}

/** Conditional ready -> delivered. */
export async function markItemDelivered(tenantId: number, itemId: number): Promise<void> {
  const { count } = await prisma.orderItem.updateMany({
    where: { id: itemId, tenantId, prepStatus: 'ready' },
    data: { prepStatus: 'delivered', deliveredAt: new Date() },
  });
  if (count === 0) throw new AppError(409, 'El ítem no está listo para entregar', 'ITEM_NOT_READY');
}

/** Marks every pending item of a station in an order as ready; returns how many changed. */
export async function markOrderStationReady(tenantId: number, orderId: number, station: ProductStation): Promise<number> {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { id: true } });
  if (!order) throw new AppError(404, 'Order not found');
  const updated = await prisma.orderItem.updateManyAndReturn({
    where: { tenantId, orderId, station, prepStatus: 'pending' },
    data: { prepStatus: 'ready', readyAt: new Date() },
    select: { id: true },
  });
  if (updated.length === 0) throw new AppError(409, 'No hay ítems pendientes en esa comanda', 'ITEM_NOT_PENDING');
  notifyItemsReady({ tenantId, itemIds: updated.map((i) => i.id) });
  return updated.length;
}
