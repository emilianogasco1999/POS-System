import { z } from 'zod';
import { MANUAL_PAYMENT_METHOD } from './payment.schema.js';
import { createOrderItemSchema } from './order.schema.js';

const tableName = z.string().trim().min(1, 'Name is required').max(40);
const tableArea = z.string().trim().max(40).nullable().optional();

export const createTableSchema = z.object({
  name: tableName,
  area: tableArea,
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const updateTableSchema = z
  .object({
    name: tableName.optional(),
    area: tableArea,
    sortOrder: z.number().int().min(0).max(10000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

/** Open a table (items optional: the table is occupied as soon as it is opened). */
export const openTableSchema = z.object({
  items: z.array(createOrderItemSchema).optional().default([]),
});

export const openAccountSchema = z.object({
  accountName: z.string().trim().min(1, 'Account name is required').max(60),
  items: z.array(createOrderItemSchema).optional().default([]),
});

export const assignRegisterSchema = z.object({
  cashRegisterId: z.number().int().positive(),
});

export const chargeTableOrderSchema = z.object({
  cashRegisterId: z.number().int().positive(),
  paymentMethod: z.enum(MANUAL_PAYMENT_METHOD),
  cashReceived: z.number().nonnegative().optional(),
});

/** Move items (whole lines or part of a line's quantity) to another table/account order or a free table. */
export const moveItemsSchema = z
  .object({
    targetTableId: z.number().int().positive().optional(),
    targetOrderId: z.number().int().positive().optional(),
    items: z
      .array(
        z.object({
          itemId: z.number().int().positive(),
          quantity: z.number().int().min(1).max(999),
        }),
      )
      .min(1, 'Select at least one item'),
  })
  .refine((v) => (v.targetTableId === undefined) !== (v.targetOrderId === undefined), {
    message: 'Provide exactly one of targetTableId or targetOrderId',
  })
  .refine((v) => new Set(v.items.map((i) => i.itemId)).size === v.items.length, {
    message: 'Each item can only appear once',
    path: ['items'],
  });

export const MAX_SPLIT_PARTS = 20;

export const splitPersonItemSchema = z.object({
  itemId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(999),
  /** Denominator for shared items (1 = whole units, 2 = halves, 3 = thirds, etc.). */
  shareDen: z.number().int().min(1).max(MAX_SPLIT_PARTS).optional().default(1),
});

export const splitPersonSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  items: z.array(splitPersonItemSchema).min(1, 'Cada persona debe tener al menos un ítem'),
});

/** Split the bill into equal parts (2..20) or by person assigning specific items/quantities. */
export const splitOrderSchema = z.union([
  z.object({
    mode: z.literal('equal').optional(),
    parts: z.number().int().min(2).max(MAX_SPLIT_PARTS),
  }),
  z.object({
    mode: z.literal('by_person'),
    people: z.array(splitPersonSchema).min(2).max(MAX_SPLIT_PARTS),
  }),
]);

/** Thermal paper widths the receipts are laid out for. */
export const PAPER_WIDTHS_MM = [58, 80] as const;
export type PaperWidthMm = (typeof PAPER_WIDTHS_MM)[number];

/** Records that a pre-account (bill preview) ticket was printed; `partNumber` is required when the bill is split. */
export const preAccountPrintSchema = z.object({
  partNumber: z.number().int().positive().optional(),
  paperWidthMm: z.union([z.literal(58), z.literal(80)]),
});
export type PreAccountPrintInput = z.infer<typeof preAccountPrintSchema>;

/** Charge one part of a split bill with a manual method (Mercado Pago QR is not available per part). */
export const chargeSplitPartSchema = chargeTableOrderSchema;

/** Change the quantity of an item that was not sent to the kitchen/bar yet. */
export const updateDraftItemSchema = z.object({
  quantity: z.number().int().min(1).max(999),
});

export type UpdateDraftItemInput = z.infer<typeof updateDraftItemSchema>;
export type MoveItemsInput = z.infer<typeof moveItemsSchema>;
export type SplitPersonItemInput = z.infer<typeof splitPersonItemSchema>;
export type SplitPersonInput = z.infer<typeof splitPersonSchema>;
export type SplitOrderInput = z.infer<typeof splitOrderSchema>;
export type ChargeSplitPartInput = z.infer<typeof chargeSplitPartSchema>;
export type CreateTableInput = z.infer<typeof createTableSchema>;
export type UpdateTableInput = z.infer<typeof updateTableSchema>;
export type OpenTableInput = z.infer<typeof openTableSchema>;
export type OpenAccountInput = z.infer<typeof openAccountSchema>;
export type ChargeTableOrderInput = z.infer<typeof chargeTableOrderSchema>;

export type TableStatus = 'free' | 'occupied';

/** The open order summary shown on an occupied table tile or open account. */
export interface OpenOrderSummary {
  id: number;
  ticketNumber: number;
  accountName: string | null;
  total: number;
  itemsCount: number;
  openedAt: string;
  /** Items ready to carry to the customer. */
  readyCount: number;
}

export interface TableMapEntry {
  id: number;
  name: string;
  area: string | null;
  sortOrder: number;
  status: TableStatus;
  order: OpenOrderSummary | null;
}

export interface TableMap {
  tables: TableMapEntry[];
  accounts: OpenOrderSummary[];
}

/** An item ready to carry that the waiter who loaded it has not delivered yet. */
export interface WaiterAlert {
  itemId: number;
  orderId: number;
  tableId: number | null;
  tableName: string | null;
  area: string | null;
  /** Set for a named account (no table). */
  accountName: string | null;
  productName: string;
  quantity: number;
  readyAt: string;
}

export interface TableConfigEntry {
  id: number;
  name: string;
  area: string | null;
  sortOrder: number;
  isActive: boolean;
  status: TableStatus;
}
