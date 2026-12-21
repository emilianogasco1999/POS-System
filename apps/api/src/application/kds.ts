import type { Prisma } from '@prisma/client';
import { orderOrigin, type CajaTrackingBoard, type KdsBoard, type KdsTicket, type ProductStation, type TrackedOrder } from '@tano/shared';
import { prisma } from '../infrastructure/database/prisma.client.js';
import { AppError } from '../presentation/middlewares/error-handler.js';
import { notifyItemsReady } from './item-events.js';
import { CAJA_AUDIENCE, publishHint } from './realtime-events.js';

const RECENTLY_READY_LIMIT = 12;
const TRACKING_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const TRACKING_ORDERS_LIMIT = 100;

/** Orders whose items can be prepared: not cancelled, and not a web order still waiting to be accepted. */
const preparableOrder = {
  status: { not: 'cancelled' },
  NOT: { channel: 'web', status: 'pending' },
} satisfies Prisma.OrderWhereInput;

export type OrderLabelSource = {
  ticketNumber: number;
  channel?: 'pos' | 'web';
  fulfillment?: 'pickup' | 'delivery' | null;
  accountName: string | null;
  customerName: string | null;
  table: { name: string } | null;
};

export function orderLabel(order: OrderLabelSource): string {
  if (order.table?.name) return order.table.name;
  if (order.accountName) return order.accountName;
  if (order.channel === 'web') {
    return order.customerName ?? `Pedido web #${order.ticketNumber}`;
  }
  return order.customerName
    ? `Mostrador #${order.ticketNumber} · ${order.customerName}`
    : `Mostrador #${order.ticketNumber}`;
}

const orderLabelSelect = {
  id: true,
  ticketNumber: true,
  accountName: true,
  customerName: true,
  channel: true,
  fulfillment: true,
  tableId: true,
  createdAt: true,
  table: { select: { name: true } },
} satisfies Prisma.OrderSelect;

/** Pending comandas of a station, grouped by order, oldest first, plus the last items marked ready or picked up. */
export async function getStationBoard(tenantId: number, station: ProductStation, now = new Date()): Promise<KdsBoard> {
  const [pending, readyOrPicked] = await Promise.all([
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
      where: { tenantId, station, prepStatus: { in: ['ready', 'picked_up'] }, order: preparableOrder },
      select: {
        id: true,
        orderId: true,
        productNameSnapshot: true,
        quantity: true,
        prepStatus: true,
        readyAt: true,
        pickedUpAt: true,
        pickedUpBy: { select: { name: true } },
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
        origin: orderOrigin(item.order),
        channel: item.order.channel,
        fulfillment: item.order.fulfillment,
        customerName: item.order.customerName,
        tableName: item.order.table?.name ?? null,
        accountName: item.order.accountName,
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
    recentlyReady: readyOrPicked.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      ticketNumber: item.order.ticketNumber,
      label: orderLabel(item.order),
      origin: orderOrigin(item.order),
      productName: item.productNameSnapshot,
      quantity: item.quantity,
      prepStatus: item.prepStatus === 'picked_up' ? 'picked_up' : 'ready',
      readyAt: (item.readyAt ?? now).toISOString(),
      pickedUpAt: item.pickedUpAt ? item.pickedUpAt.toISOString() : null,
      pickedUpByName: item.pickedUpBy?.name ?? null,
    })),
  };
}

/** Finds an item of the tenant (404 otherwise). */
export async function findTenantItem(tenantId: number, itemId: number) {
  const item = await prisma.orderItem.findFirst({
    where: { id: itemId, tenantId },
    select: { id: true, orderId: true, station: true, prepStatus: true },
  });
  if (!item) throw new AppError(404, 'Item not found');
  return item;
}

/** Emits a real-time hint to Caja/Web operators when items of a non-table order become ready. */
async function notifyCajaReadyIfNonTable(
  tenantId: number,
  orderId: number,
  count: number,
  itemIds: number[],
): Promise<void> {
  if (count <= 0 || itemIds.length === 0) return;
  // Best effort: the item is already ready, so a failed lookup must not turn the kitchen's tap into a 500
  // (a retry would then hit 409 ITEM_NOT_PENDING).
  try {
    const order = await prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: orderLabelSelect,
    });
    if (!order || order.tableId !== null || order.accountName !== null) return;
    publishHint({
      tenantId,
      type: 'caja-items-ready',
      audience: CAJA_AUDIENCE,
      data: {
        orderId: order.id,
        ticketNumber: order.ticketNumber,
        channel: order.channel,
        label: orderLabel(order),
        count,
        itemsKey: [...itemIds].sort((a, b) => a - b).join('-'),
      },
    });
  } catch (err) {
    console.error('[kds] could not announce ready items to Caja:', err);
  }
}

/** Conditional pending -> ready: only one of two concurrent taps wins, the other gets 409. */
export async function markItemReady(tenantId: number, itemId: number): Promise<void> {
  const updated = await prisma.orderItem.updateManyAndReturn({
    where: { id: itemId, tenantId, prepStatus: 'pending' },
    data: { prepStatus: 'ready', readyAt: new Date() },
    select: { id: true, orderId: true, quantity: true },
  });
  if (updated.length === 0) throw new AppError(409, 'El ítem ya no está pendiente', 'ITEM_NOT_PENDING');
  notifyItemsReady({ tenantId, itemIds: [itemId] });
  await notifyCajaReadyIfNonTable(tenantId, updated[0]!.orderId, updated[0]!.quantity, [itemId]);
}

/** Marks every pending item of a station in an order as ready; returns how many changed. */
export async function markOrderStationReady(tenantId: number, orderId: number, station: ProductStation): Promise<number> {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { id: true } });
  if (!order) throw new AppError(404, 'Order not found');
  const updated = await prisma.orderItem.updateManyAndReturn({
    where: { tenantId, orderId, station, prepStatus: 'pending' },
    data: { prepStatus: 'ready', readyAt: new Date() },
    select: { id: true, quantity: true },
  });
  if (updated.length === 0) throw new AppError(409, 'No hay ítems pendientes en esa comanda', 'ITEM_NOT_PENDING');
  const itemIds = updated.map((i) => i.id);
  notifyItemsReady({ tenantId, itemIds });
  const units = updated.reduce((sum, i) => sum + i.quantity, 0);
  await notifyCajaReadyIfNonTable(tenantId, orderId, units, itemIds);
  return updated.length;
}

/** Conditional ready -> picked_up, recording which operator took the item from kitchen/bar. */
export async function markItemPickedUp(tenantId: number, itemId: number, profileId: number | null): Promise<void> {
  const { count } = await prisma.orderItem.updateMany({
    where: { id: itemId, tenantId, prepStatus: 'ready', order: preparableOrder },
    data: { prepStatus: 'picked_up', pickedUpAt: new Date(), pickedUpById: profileId },
  });
  if (count === 0) throw new AppError(409, 'El ítem no está listo para retirar', 'ITEM_NOT_READY');
}

/**
 * Flexible delivery transition:
 * - picked_up -> delivered: keeps the existing pickedUpBy/pickedUpAt and records deliveredBy/deliveredAt.
 * - ready -> delivered (direct counter/table handoff): records the same operator for both pickup and delivery.
 */
export async function markItemDelivered(tenantId: number, itemId: number, profileId: number | null): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const fromPicked = await tx.orderItem.updateMany({
      where: { id: itemId, tenantId, prepStatus: 'picked_up', order: preparableOrder },
      data: { prepStatus: 'delivered', deliveredAt: now, deliveredById: profileId },
    });
    if (fromPicked.count > 0) return;

    const fromReady = await tx.orderItem.updateMany({
      where: { id: itemId, tenantId, prepStatus: 'ready', order: preparableOrder },
      data: {
        prepStatus: 'delivered',
        pickedUpAt: now,
        pickedUpById: profileId,
        deliveredAt: now,
        deliveredById: profileId,
      },
    });
    if (fromReady.count === 0) {
      throw new AppError(409, 'El ítem no está listo para entregar', 'ITEM_NOT_READY');
    }
  });
}

/** Marks every ready item of an order as picked_up by the active operator. */
export async function markOrderPickedUp(tenantId: number, orderId: number, profileId: number | null): Promise<number> {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { id: true } });
  if (!order) throw new AppError(404, 'Order not found');
  const { count } = await prisma.orderItem.updateMany({
    where: { tenantId, orderId, prepStatus: 'ready', order: preparableOrder },
    data: { prepStatus: 'picked_up', pickedUpAt: new Date(), pickedUpById: profileId },
  });
  if (count === 0) throw new AppError(409, 'No hay ítems listos para retirar en este pedido', 'ITEM_NOT_READY');
  return count;
}

/** Marks every ready or picked_up item of an order as delivered by the active operator. */
export async function markOrderDelivered(tenantId: number, orderId: number, profileId: number | null): Promise<number> {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { id: true } });
  if (!order) throw new AppError(404, 'Order not found');
  const now = new Date();
  const count = await prisma.$transaction(async (tx) => {
    const picked = await tx.orderItem.updateMany({
      where: { tenantId, orderId, prepStatus: 'picked_up', order: preparableOrder },
      data: { prepStatus: 'delivered', deliveredAt: now, deliveredById: profileId },
    });
    const ready = await tx.orderItem.updateMany({
      where: { tenantId, orderId, prepStatus: 'ready', order: preparableOrder },
      data: {
        prepStatus: 'delivered',
        pickedUpAt: now,
        pickedUpById: profileId,
        deliveredAt: now,
        deliveredById: profileId,
      },
    });
    return picked.count + ready.count;
  });
  if (count === 0) throw new AppError(409, 'No hay ítems listos o retirados para entregar en este pedido', 'ITEM_NOT_READY');
  return count;
}

/**
 * Post-KDS tracking board for counter (Caja) and accepted/paid web orders (non-table, non-account).
 * Always surfaces any active undelivered order from the last 24h plus recent delivered orders of the active shift/day.
 */
export async function getCajaTrackingBoard(
  tenantId: number,
  opts: { cashShiftId?: number; now?: Date } = {},
): Promise<CajaTrackingBoard> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - TRACKING_LOOKBACK_MS);
  const activeItemsFilter: Prisma.OrderWhereInput = {
    items: { some: { prepStatus: { in: ['pending', 'ready', 'picked_up'] } } },
    createdAt: { gte: since },
  };

  const scopeFilter: Prisma.OrderWhereInput = opts.cashShiftId
    ? { OR: [{ cashShiftId: opts.cashShiftId }, activeItemsFilter] }
    : { createdAt: { gte: since } };

  const include = {
    cashRegister: { select: { name: true } },
    createdBy: { select: { id: true, name: true } },
    table: { select: { name: true } },
    items: {
      orderBy: { id: 'asc' },
      include: {
        pickedUpBy: { select: { id: true, name: true } },
        deliveredBy: { select: { id: true, name: true } },
      },
    },
  } satisfies Prisma.OrderInclude;
  const base: Prisma.OrderWhereInput = { tenantId, tableId: null, accountName: null, ...preparableOrder };
  const newestFirst = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.OrderOrderByWithRelationInput[];

  // Undelivered orders are what the counters and the "Activas" tab exist for: they are never cut by the cap,
  // however busy the shift was. Only the already-delivered history is limited.
  const activeRows = await prisma.order.findMany({
    where: { ...base, ...activeItemsFilter },
    include,
    orderBy: newestFirst,
  });
  const historyRows = await prisma.order.findMany({
    where: { AND: [base, scopeFilter, { id: { notIn: activeRows.map((o) => o.id) } }] },
    include,
    orderBy: newestFirst,
    take: TRACKING_ORDERS_LIMIT,
  });
  const rows = [...activeRows, ...historyRows].sort(
    (x, y) => y.createdAt.getTime() - x.createdAt.getTime() || y.id - x.id,
  );

  let readyItemsCount = 0;
  let activeOrdersCount = 0;

  const orders: TrackedOrder[] = rows.map((order) => {
    const hasActive = order.items.some((i) => i.prepStatus !== 'delivered');
    if (hasActive) activeOrdersCount += 1;
    for (const item of order.items) {
      if (item.prepStatus === 'ready') readyItemsCount += item.quantity;
    }
    return {
      id: order.id,
      ticketNumber: order.ticketNumber,
      status: order.status,
      channel: order.channel,
      fulfillment: order.fulfillment,
      origin: orderOrigin(order),
      label: orderLabel(order),
      customerName: order.customerName,
      cashShiftId: order.cashShiftId,
      cashRegisterName: order.cashRegister?.name ?? null,
      createdBy: order.createdBy,
      createdAt: order.createdAt.toISOString(),
      items: order.items.map((item) => ({
        id: item.id,
        productName: item.productNameSnapshot,
        quantity: item.quantity,
        note: item.note,
        station: item.station,
        prepStatus: item.prepStatus,
        sentAt: item.sentAt.toISOString(),
        readyAt: item.readyAt ? item.readyAt.toISOString() : null,
        pickedUpAt: item.pickedUpAt ? item.pickedUpAt.toISOString() : null,
        pickedUpBy: item.pickedUpBy,
        deliveredAt: item.deliveredAt ? item.deliveredAt.toISOString() : null,
        deliveredBy: item.deliveredBy,
      })),
    };
  });

  return { readyItemsCount, activeOrdersCount, orders };
}
