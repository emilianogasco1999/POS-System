import { KDS_AUDIENCE, TABLES_AUDIENCE } from '../../application/realtime-events.js';
import { hintOnWrite } from '../middlewares/realtime-hints.js';
import { Router, type Request, type Response, type Router as ExpressRouter } from 'express';
import {
  assignRegisterSchema,
  chargeSplitPartSchema,
  chargeTableOrderSchema,
  createTableSchema,
  moveItemsSchema,
  openAccountSchema,
  openTableSchema,
  preAccountPrintSchema,
  splitOrderSchema,
  updateDraftItemSchema,
  updateTableSchema,
  type PreAccountPrintInput,
  type SplitOrderInput,
  type TableConfigEntry,
  type TableMap,
  type WaiterAlert,
} from '@tano/shared';
import {
  assignRegisterToTableOrder,
  chargeTableOrder,
  moveTableItems,
  openTableOrder,
  removeDraftItem,
  sendTableOrder,
  summarizeOrder,
  tableOrderInclude,
  tableOrderScope,
  updateDraftItemQuantity,
} from '../../application/table-orders.js';
import {
  chargeSplitPart,
  splitTableOrder,
  splitTableOrderByPerson,
  undoTableSplit,
} from '../../application/table-splits.js';
import { recordPreAccountPrint } from '../../application/pre-account-prints.js';
import { PaymentAlreadyApprovedError, toPaymentView } from '../../application/qr-payments.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { hasOperatorPermission, requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

/** Mounted behind requireOperator + requirePlan('premium'). */
/** Loading products into an order is selling: opening with items needs orders.create like adding them later. */
function requireOrdersCreateForItems(req: Request, items: unknown[]): void {
  if (items.length > 0 && !hasOperatorPermission(req, 'orders.create')) {
    throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
  }
}

export const tablesRouter: ExpressRouter = Router();

// Every successful write refreshes the other terminals' tables; sending items also refreshes the KDS screens.
tablesRouter.use(hintOnWrite('tables-changed', TABLES_AUDIENCE));
tablesRouter.use('/orders/:orderId/send', hintOnWrite('kds-changed', KDS_AUDIENCE));

function parseId(raw: unknown, label = 'ID'): number {
  const id = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(id)) throw new AppError(400, `Invalid ${label}`);
  return id;
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002';
}

function sendAlreadyApproved(res: Response, err: PaymentAlreadyApprovedError): void {
  res.status(409).json({ error: err.message, code: err.code, data: toPaymentView(err.payment) });
}

const duplicateName = () => new AppError(409, 'Ya existe una mesa con ese nombre', 'TABLE_NAME_TAKEN');

/** Any of the table operation permissions: reading the map and an order. */
const canSeeTables = requirePermission('tables.open', 'tables.move', 'tables.split', 'tables.charge');

/**
 * @openapi
 * /api/tables:
 *   get:
 *     tags: [Tables]
 *     summary: Table map (Premium) - active tables free/occupied with their open order, plus open named accounts
 *     responses:
 *       200:
 *         description: "{ data: { tables: [{ id, name, area, sortOrder, status, order }], accounts: [OpenOrderSummary] } }"
 *       403:
 *         description: The business is on the standard plan (code PLAN_REQUIRED)
 */
tablesRouter.get('/', canSeeTables, async (req, res) => {
  const [tables, openOrders] = await Promise.all([
    prisma.table.findMany({
      where: { tenantId: req.tenantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.order.findMany({
      where: { tenantId: req.tenantId, status: 'open', ...tableOrderScope },
      select: {
        id: true,
        ticketNumber: true,
        accountName: true,
        totalAmount: true,
        createdAt: true,
        tableId: true,
        items: { select: { quantity: true, prepStatus: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const byTable = new Map(openOrders.filter((o) => o.tableId !== null).map((o) => [o.tableId!, o]));
  const map: TableMap = {
    tables: tables.map((t) => {
      const open = byTable.get(t.id);
      return {
        id: t.id,
        name: t.name,
        area: t.area,
        sortOrder: t.sortOrder,
        status: open ? 'occupied' : 'free',
        order: open ? summarizeOrder(open) : null,
      };
    }),
    accounts: openOrders.filter((o) => o.tableId === null && o.accountName !== null).map(summarizeOrder),
  };
  res.json({ data: map });
});

/**
 * @openapi
 * /api/tables/alerts:
 *   get:
 *     tags: [Tables]
 *     summary: Ready-to-carry items that the active operator loaded and has not delivered yet
 *     description: Polled by the web (ETag/304 when nothing changed). A push channel can later publish the same payload.
 *     responses:
 *       200:
 *         description: "{ data: { alerts: WaiterAlert[] } } oldest ready first"
 *       304: { description: Nothing changed since the ETag sent in If-None-Match }
 */
tablesRouter.get('/alerts', canSeeTables, async (req, res) => {
  if (req.profileId == null) {
    res.json({ data: { alerts: [] } });
    return;
  }
  const items = await prisma.orderItem.findMany({
    where: {
      tenantId: req.tenantId,
      addedById: req.profileId,
      prepStatus: 'ready',
      order: { status: 'open', ...tableOrderScope },
    },
    select: {
      id: true,
      quantity: true,
      productNameSnapshot: true,
      readyAt: true,
      order: { select: { id: true, accountName: true, table: { select: { id: true, name: true, area: true } } } },
    },
    orderBy: [{ readyAt: 'asc' }, { id: 'asc' }],
  });
  const alerts: WaiterAlert[] = items.map((item) => ({
    itemId: item.id,
    orderId: item.order.id,
    tableId: item.order.table?.id ?? null,
    tableName: item.order.table?.name ?? null,
    area: item.order.table?.area ?? null,
    accountName: item.order.accountName,
    productName: item.productNameSnapshot,
    quantity: item.quantity,
    readyAt: (item.readyAt ?? new Date()).toISOString(),
  }));
  res.json({ data: { alerts } });
});

/**
 * @openapi
 * /api/tables/config:
 *   get:
 *     tags: [Tables]
 *     summary: Lists every table including inactive ones (settings.business)
 *     responses:
 *       200: { description: Table configuration list }
 */
tablesRouter.get('/config', requirePermission('settings.business'), async (req, res) => {
  const [tables, occupied] = await Promise.all([
    prisma.table.findMany({
      where: { tenantId: req.tenantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.order.findMany({
      where: { tenantId: req.tenantId, status: 'open', tableId: { not: null } },
      select: { tableId: true },
    }),
  ]);
  const occupiedIds = new Set(occupied.map((o) => o.tableId));
  const data: TableConfigEntry[] = tables.map((t) => ({
    id: t.id,
    name: t.name,
    area: t.area,
    sortOrder: t.sortOrder,
    isActive: t.isActive,
    status: occupiedIds.has(t.id) ? 'occupied' : 'free',
  }));
  res.json({ data });
});

/**
 * @openapi
 * /api/tables/config:
 *   post:
 *     tags: [Tables]
 *     summary: Creates a table (settings.business)
 *     responses:
 *       201: { description: Table created }
 *       409: { description: Duplicate name (TABLE_NAME_TAKEN) }
 */
tablesRouter.post(
  '/config',
  requirePermission('settings.business'),
  validateRequest(createTableSchema),
  async (req, res) => {
    const { name, area, sortOrder } = req.body as { name: string; area?: string | null; sortOrder?: number };
    try {
      const table = await prisma.table.create({
        data: { tenantId: req.tenantId, name, area: area || null, sortOrder: sortOrder ?? 0 },
      });
      res.status(201).json({ data: { ...table, status: 'free' } });
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateName();
      throw err;
    }
  },
);

/**
 * @openapi
 * /api/tables/config/{id}:
 *   patch:
 *     tags: [Tables]
 *     summary: Renames, moves to an area, reorders or (de)activates a table (settings.business)
 *     responses:
 *       200: { description: Table updated }
 *       404: { description: Table not found }
 *       409: { description: Duplicate name, or deactivating a table with an open order (TABLE_OCCUPIED) }
 */
tablesRouter.patch(
  '/config/:id',
  requirePermission('settings.business'),
  validateRequest(updateTableSchema),
  async (req, res) => {
    const id = parseId(req.params.id, 'table ID');
    const body = req.body as { name?: string; area?: string | null; sortOrder?: number; isActive?: boolean };

    try {
      const updated = await prisma.$transaction(async (tx) => {
        // Same row lock as opening the table: deactivating and opening cannot interleave.
        const locked = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM tables WHERE id = ${id} AND tenant_id = ${req.tenantId} FOR UPDATE`;
        if (locked.length === 0) throw new AppError(404, 'Table not found');
        if (body.isActive === false) {
          const open = await tx.order.count({ where: { tenantId: req.tenantId, tableId: id, status: 'open' } });
          if (open > 0) {
            throw new AppError(409, 'No se puede desactivar una mesa con un pedido abierto', 'TABLE_OCCUPIED');
          }
        }
        return tx.table.update({
          where: { id },
          data: {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.area !== undefined ? { area: body.area || null } : {}),
            ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          },
        });
      });
      const occupied = (await prisma.order.count({ where: { tenantId: req.tenantId, tableId: id, status: 'open' } })) > 0;
      res.json({ data: { ...updated, status: occupied ? 'occupied' : 'free' } });
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicateName();
      throw err;
    }
  },
);

/**
 * @openapi
 * /api/tables/accounts:
 *   post:
 *     tags: [Tables]
 *     summary: Opens a named account (an open order without a table) (tables.open)
 *     responses:
 *       201: { description: Open order with accountName }
 */
tablesRouter.post(
  '/accounts',
  requirePermission('tables.open'),
  validateRequest(openAccountSchema),
  async (req, res) => {
    const { accountName, items } = req.body as {
      accountName: string;
      items: Array<{ productId: number; quantity: number; note?: string | null }>;
    };
    requireOrdersCreateForItems(req, items);
    const order = await openTableOrder({ tenantId: req.tenantId, profileId: req.profileId!, accountName, items });
    res.status(201).json({ data: order });
  },
);

/**
 * @openapi
 * /api/tables/orders/{orderId}:
 *   get:
 *     tags: [Tables]
 *     summary: Detail of a table or account order with items and prep status
 *     responses:
 *       200: { description: Order }
 *       404: { description: Order not found }
 */
tablesRouter.get('/orders/:orderId', canSeeTables, async (req, res) => {
  const orderId = parseId(req.params.orderId, 'order ID');
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenantId: req.tenantId, ...tableOrderScope },
    include: tableOrderInclude,
  });
  if (!order) throw new AppError(404, 'Order not found');
  res.json({ data: order });
});

/**
 * @openapi
 * /api/tables/orders/{orderId}/assign-register:
 *   post:
 *     tags: [Tables]
 *     summary: Binds an open table/account order to a register and its open shift (needed before a Mercado Pago QR)
 *     responses:
 *       200: { description: Order with register and shift assigned }
 *       409: { description: The register has no open shift, or a QR is pending on another register }
 */
tablesRouter.post(
  '/orders/:orderId/assign-register',
  requirePermission('tables.charge'),
  validateRequest(assignRegisterSchema),
  async (req, res) => {
    const orderId = parseId(req.params.orderId, 'order ID');
    const { cashRegisterId } = req.body as { cashRegisterId: number };
    const order = await assignRegisterToTableOrder(req.tenantId, orderId, cashRegisterId);
    res.json({ data: order });
  },
);

/**
 * @openapi
 * /api/tables/orders/{orderId}/charge:
 *   post:
 *     tags: [Tables]
 *     summary: Charges a table/account order (open -> paid) in the open shift of the chosen register
 *     responses:
 *       200: { description: Order paid; the table is free again }
 *       400: { description: Cash received is lower than the total }
 *       404: { description: Order not found }
 *       409: { description: Order not open, or the register has no open shift }
 */
tablesRouter.post(
  '/orders/:orderId/charge',
  requirePermission('tables.charge'),
  validateRequest(chargeTableOrderSchema),
  async (req, res) => {
    const orderId = parseId(req.params.orderId, 'order ID');
    const { cashRegisterId, paymentMethod, cashReceived } = req.body as {
      cashRegisterId: number;
      paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
      cashReceived?: number;
    };
    try {
      const paid = await chargeTableOrder({
        tenantId: req.tenantId,
        orderId,
        cashRegisterId,
        paymentMethod,
        cashReceived,
      });
      res.json({ data: paid });
    } catch (err) {
      if (err instanceof PaymentAlreadyApprovedError) {
        sendAlreadyApproved(res, err);
        return;
      }
      throw err;
    }
  },
);

/**
 * @openapi
 * /api/tables/orders/{orderId}/pre-account-prints:
 *   post:
 *     tags: [Tables]
 *     summary: Records the print of a pre-account ticket (bill preview, not valid as an invoice)
 *     description: One per part when the bill is split. A reprint is another record.
 *     responses:
 *       201: { description: Print recorded; the client then prints the ticket }
 *       409: { description: Account not open, unsent items, split part required, or part already paid }
 */
tablesRouter.post(
  '/orders/:orderId/pre-account-prints',
  canSeeTables,
  validateRequest(preAccountPrintSchema),
  async (req, res) => {
    const { partNumber, paperWidthMm } = req.body as PreAccountPrintInput;
    const print = await recordPreAccountPrint({
      tenantId: req.tenantId,
      orderId: parseId(req.params.orderId, 'order ID'),
      profileId: req.profileId ?? null,
      paperWidthMm,
      partNumber,
    });
    res.status(201).json({ data: print });
  },
);

/**
 * @openapi
 * /api/tables/orders/{orderId}/send:
 *   post:
 *     tags: [Tables]
 *     summary: The waiter confirms the order - every unsent (draft) item reaches the kitchen/bar (orders.create)
 *     responses:
 *       200: { description: Order with its items now pending }
 *       409: { description: Nothing to send (NOTHING_TO_SEND) or the order is split/being paid }
 */
tablesRouter.post('/orders/:orderId/send', requirePermission('orders.create'), async (req, res) => {
  const order = await sendTableOrder(req.tenantId, parseId(req.params.orderId, 'order ID'));
  res.json({ data: order });
});

/**
 * @openapi
 * /api/tables/orders/{orderId}/items/{itemId}:
 *   patch:
 *     tags: [Tables]
 *     summary: Changes the quantity of an unsent (draft) item (orders.create)
 *     responses:
 *       200: { description: Updated order }
 *       409: { description: The item was already sent (ITEM_NOT_DRAFT) }
 *   delete:
 *     tags: [Tables]
 *     summary: Removes an unsent (draft) item; removing the last one deletes the empty order and frees the table (orders.create)
 *     responses:
 *       200: { description: "Updated order, or { data: null } when the order was deleted" }
 *       409: { description: The item was already sent (ITEM_NOT_DRAFT) }
 */
tablesRouter.patch(
  '/orders/:orderId/items/:itemId',
  requirePermission('orders.create'),
  validateRequest(updateDraftItemSchema),
  async (req, res) => {
    const { quantity } = req.body as { quantity: number };
    const order = await updateDraftItemQuantity(
      req.tenantId,
      parseId(req.params.orderId, 'order ID'),
      parseId(req.params.itemId, 'item ID'),
      quantity,
    );
    res.json({ data: order });
  },
);

tablesRouter.delete('/orders/:orderId/items/:itemId', requirePermission('orders.create'), async (req, res) => {
  const order = await removeDraftItem(
    req.tenantId,
    parseId(req.params.orderId, 'order ID'),
    parseId(req.params.itemId, 'item ID'),
  );
  res.json({ data: order });
});

/**
 * @openapi
 * /api/tables/orders/{orderId}/move:
 *   post:
 *     tags: [Tables]
 *     summary: Moves items (whole lines or part of a quantity) to another open table/account or a free table (tables.move)
 *     responses:
 *       200: { description: "{ data: { source, target } } with both orders recalculated; source is null when it was left empty and deleted (its table is free)" }
 *       409: { description: PAYMENT_IN_PROGRESS (pending QR), SPLIT_IN_PROGRESS, or an order that is not open }
 */
tablesRouter.post(
  '/orders/:orderId/move',
  requirePermission('tables.move'),
  validateRequest(moveItemsSchema),
  async (req, res) => {
    const sourceOrderId = parseId(req.params.orderId, 'order ID');
    const { targetTableId, targetOrderId, items } = req.body as {
      targetTableId?: number;
      targetOrderId?: number;
      items: Array<{ itemId: number; quantity: number }>;
    };
    const moved = await moveTableItems({
      tenantId: req.tenantId,
      profileId: req.profileId!,
      sourceOrderId,
      targetTableId,
      targetOrderId,
      items,
    });
    res.json({ data: moved });
  },
);

/**
 * @openapi
 * /api/tables/orders/{orderId}/split:
 *   post:
 *     tags: [Tables]
 *     summary: Splits the bill into 2..20 equal parts (the last part absorbs the cent remainder) (tables.split)
 *     responses:
 *       200: { description: Order with its parts }
 *       409: { description: A part is already paid (SPLIT_PARTS_PAID) or a QR is pending }
 *   delete:
 *     tags: [Tables]
 *     summary: Undoes the division while no part is paid (tables.split)
 *     responses:
 *       200: { description: Order without parts }
 */
tablesRouter.post(
  '/orders/:orderId/split',
  requirePermission('tables.split'),
  validateRequest(splitOrderSchema),
  async (req, res) => {
    const orderId = parseId(req.params.orderId, 'order ID');
    const body = req.body as SplitOrderInput;
    const data =
      body.mode === 'by_person'
        ? await splitTableOrderByPerson({ tenantId: req.tenantId, orderId, people: body.people })
        : await splitTableOrder({ tenantId: req.tenantId, orderId, parts: body.parts });
    res.json({ data });
  },
);

tablesRouter.delete('/orders/:orderId/split', requirePermission('tables.split'), async (req, res) => {
  const orderId = parseId(req.params.orderId, 'order ID');
  res.json({ data: await undoTableSplit(req.tenantId, orderId) });
});

/**
 * @openapi
 * /api/tables/orders/{orderId}/splits/{partNumber}/charge:
 *   post:
 *     tags: [Tables]
 *     summary: Charges one part of a split bill with a manual method; the last part closes the order (tables.charge)
 *     responses:
 *       200: { description: Order (paid when it was the last part) }
 *       400: { description: Cash received is lower than the part }
 *       409: { description: Part already paid (SPLIT_PART_PAID) or the register has no open shift }
 */
tablesRouter.post(
  '/orders/:orderId/splits/:partNumber/charge',
  requirePermission('tables.charge'),
  validateRequest(chargeSplitPartSchema),
  async (req, res) => {
    const orderId = parseId(req.params.orderId, 'order ID');
    const partNumber = parseId(req.params.partNumber, 'part number');
    const { cashRegisterId, paymentMethod, cashReceived } = req.body as {
      cashRegisterId: number;
      paymentMethod: 'cash' | 'transfer' | 'card' | 'qr';
      cashReceived?: number;
    };
    const order = await chargeSplitPart({
      tenantId: req.tenantId,
      profileId: req.profileId!,
      orderId,
      partNumber,
      cashRegisterId,
      paymentMethod,
      cashReceived,
    });
    res.json({ data: order });
  },
);

/**
 * @openapi
 * /api/tables/{id}/open:
 *   post:
 *     tags: [Tables]
 *     summary: Opens a free table as an open order (tables.open); items optional
 *     responses:
 *       201: { description: Open order }
 *       404: { description: Table not found }
 *       409: { description: The table is occupied (TABLE_OCCUPIED) or inactive }
 */
tablesRouter.post(
  '/:id/open',
  requirePermission('tables.open'),
  validateRequest(openTableSchema),
  async (req, res) => {
    const tableId = parseId(req.params.id, 'table ID');
    const { items } = req.body as { items: Array<{ productId: number; quantity: number; note?: string | null }> };
    requireOrdersCreateForItems(req, items);
    const order = await openTableOrder({ tenantId: req.tenantId, profileId: req.profileId!, tableId, items });
    res.status(201).json({ data: order });
  },
);
