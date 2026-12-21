import { CAJA_AUDIENCE, KDS_AUDIENCE, TABLES_AUDIENCE } from '../../application/realtime-events.js';
import { hintOnWrite } from '../middlewares/realtime-hints.js';
import { Router, type Request, type Router as ExpressRouter } from 'express';
import { kdsQuerySchema, kdsTrackingQuerySchema, type Permission, type ProductStation } from '@tano/shared';
import {
  findTenantItem,
  getCajaTrackingBoard,
  getStationBoard,
  markItemDelivered,
  markItemPickedUp,
  markItemReady,
  markOrderDelivered,
  markOrderPickedUp,
  markOrderStationReady,
} from '../../application/kds.js';
import { AppError } from '../middlewares/error-handler.js';
import { hasOperatorPermission, requirePermission } from '../middlewares/permissions.js';

/** Mounted behind requireOperator + requirePlan('premium'). */
export const kdsRouter: ExpressRouter = Router();

// Marking ready, picking up or delivering changes other KDS screens, waiters' tables, and Caja tracking.
kdsRouter.use(hintOnWrite('kds-changed', KDS_AUDIENCE));
kdsRouter.use(hintOnWrite('tables-changed', TABLES_AUDIENCE));
kdsRouter.use(hintOnWrite('caja-orders-changed', CAJA_AUDIENCE));

const STATION_PERMISSION: Record<ProductStation, Permission> = { bar: 'kds.bar', kitchen: 'kds.kitchen' };

/** Waiters, cashiers and web-order operators may pick up and deliver ready comandas; station-only roles may not. */
const canCarryComanda = requirePermission('tables.open', 'orders.create', 'web_orders.decide');
const canTrackCajaComandas = requirePermission('orders.create', 'web_orders.view', 'cash.open', 'cash.close');

function parseId(raw: unknown, label = 'ID'): number {
  const id = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(id)) throw new AppError(400, `Invalid ${label}`);
  return id;
}

function parseStation(req: Request): ProductStation {
  const parsed = kdsQuerySchema.safeParse(req.query);
  if (!parsed.success) throw new AppError(400, 'station must be bar or kitchen');
  return parsed.data.station;
}

function requireStationPermission(req: Request, station: ProductStation): void {
  if (!hasOperatorPermission(req, STATION_PERMISSION[station])) {
    throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
  }
}

/**
 * @openapi
 * /api/kds:
 *   get:
 *     tags: [KDS]
 *     summary: Pending comandas of a station (Premium), grouped per order, oldest first
 *     parameters:
 *       - { in: query, name: station, required: true, schema: { type: string, enum: [bar, kitchen] } }
 *     responses:
 *       200: { description: "{ data: { station, tickets, recentlyReady } }" }
 *       403: { description: Plan or station permission missing }
 */
kdsRouter.get('/', async (req, res) => {
  const station = parseStation(req);
  requireStationPermission(req, station);
  res.json({ data: await getStationBoard(req.tenantId, station) });
});

/**
 * @openapi
 * /api/kds/tracking:
 *   get:
 *     tags: [KDS]
 *     summary: Post-KDS tracking of counter (Caja) and accepted/paid web orders (Premium)
 *     parameters:
 *       - { in: query, name: cashShiftId, required: false, schema: { type: integer } }
 *     responses:
 *       200: { description: "{ data: { readyItemsCount, activeOrdersCount, orders } }" }
 *       403: { description: Plan or permission missing }
 */
kdsRouter.get('/tracking', canTrackCajaComandas, async (req, res) => {
  const parsed = kdsTrackingQuerySchema.safeParse(req.query);
  if (!parsed.success) throw new AppError(400, 'Invalid tracking query');
  res.json({ data: await getCajaTrackingBoard(req.tenantId, { cashShiftId: parsed.data.cashShiftId }) });
});

/**
 * @openapi
 * /api/kds/items/{id}/ready:
 *   post:
 *     tags: [KDS]
 *     summary: Marks a pending item ready (pending -> ready)
 *     responses:
 *       204: { description: Marked ready }
 *       404: { description: Item not found }
 *       409: { description: The item is not pending }
 */
kdsRouter.post('/items/:id/ready', requirePermission('kds.ready'), async (req, res) => {
  const item = await findTenantItem(req.tenantId, parseId(req.params.id, 'item ID'));
  requireStationPermission(req, item.station);
  await markItemReady(req.tenantId, item.id);
  res.status(204).end();
});

/**
 * @openapi
 * /api/kds/orders/{orderId}/ready:
 *   post:
 *     tags: [KDS]
 *     summary: Marks every pending item of a station in an order ready
 *     parameters:
 *       - { in: query, name: station, required: true, schema: { type: string, enum: [bar, kitchen] } }
 *     responses:
 *       200: { description: "{ data: { updated } }" }
 *       404: { description: Order not found }
 *       409: { description: Nothing pending }
 */
kdsRouter.post('/orders/:orderId/ready', requirePermission('kds.ready'), async (req, res) => {
  const station = parseStation(req);
  requireStationPermission(req, station);
  const updated = await markOrderStationReady(req.tenantId, parseId(req.params.orderId, 'order ID'), station);
  res.json({ data: { updated } });
});

/**
 * @openapi
 * /api/kds/items/{id}/pickup:
 *   post:
 *     tags: [KDS]
 *     summary: Marks a ready item as picked up from kitchen/bar (ready -> picked_up) by the active operator
 *     responses:
 *       204: { description: Marked picked up }
 *       404: { description: Item not found }
 *       409: { description: The item is not ready }
 */
kdsRouter.post('/items/:id/pickup', canCarryComanda, async (req, res) => {
  const item = await findTenantItem(req.tenantId, parseId(req.params.id, 'item ID'));
  await markItemPickedUp(req.tenantId, item.id, req.profileId ?? null);
  res.status(204).end();
});

/**
 * @openapi
 * /api/kds/orders/{orderId}/pickup:
 *   post:
 *     tags: [KDS]
 *     summary: Marks every ready item of an order as picked up by the active operator
 *     responses:
 *       200: { description: "{ data: { updated } }" }
 *       404: { description: Order not found }
 *       409: { description: Nothing ready }
 */
kdsRouter.post('/orders/:orderId/pickup', canCarryComanda, async (req, res) => {
  const updated = await markOrderPickedUp(req.tenantId, parseId(req.params.orderId, 'order ID'), req.profileId ?? null);
  res.json({ data: { updated } });
});

/**
 * @openapi
 * /api/kds/items/{id}/delivered:
 *   post:
 *     tags: [KDS]
 *     summary: Marks a ready or picked-up item delivered (ready|picked_up -> delivered) by the active operator
 *     responses:
 *       204: { description: Marked delivered }
 *       404: { description: Item not found }
 *       409: { description: The item is neither ready nor picked up }
 */
kdsRouter.post('/items/:id/delivered', canCarryComanda, async (req, res) => {
  const item = await findTenantItem(req.tenantId, parseId(req.params.id, 'item ID'));
  await markItemDelivered(req.tenantId, item.id, req.profileId ?? null);
  res.status(204).end();
});

/**
 * @openapi
 * /api/kds/orders/{orderId}/delivered:
 *   post:
 *     tags: [KDS]
 *     summary: Marks every ready or picked-up item of an order delivered by the active operator
 *     responses:
 *       200: { description: "{ data: { updated } }" }
 *       404: { description: Order not found }
 *       409: { description: Nothing ready or picked up }
 */
kdsRouter.post('/orders/:orderId/delivered', canCarryComanda, async (req, res) => {
  const updated = await markOrderDelivered(req.tenantId, parseId(req.params.orderId, 'order ID'), req.profileId ?? null);
  res.json({ data: { updated } });
});
