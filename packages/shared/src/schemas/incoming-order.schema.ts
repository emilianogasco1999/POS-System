import { z } from 'zod';
import { PAYMENT_METHOD } from '../constants/enums.js';

export const listIncomingOrdersQuerySchema = z.object({
  status: z.enum(['pending', 'open']).optional(),
});

export const WEB_ORDER_HISTORY_STATUS = ['pending', 'accepted', 'paid', 'rejected', 'voided'] as const;
export type WebOrderHistoryStatus = (typeof WEB_ORDER_HISTORY_STATUS)[number];

const businessDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

export const listWebOrderHistoryQuerySchema = z.object({
  fulfillment: z.enum(['pickup', 'delivery']).optional(),
  status: z.enum(WEB_ORDER_HISTORY_STATUS).optional(),
  from: businessDay.optional(),
  to: businessDay.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const acceptIncomingOrderSchema = z.object({
  cashRegisterId: z.number().int().positive(),
});

export const rejectIncomingOrderSchema = z.object({
  reason: z.string().trim().max(255).optional().nullable(),
});

/**
 * Edits an incoming web order (pending or accepted). `items` targets existing lines by id (quantity 0
 * removes one); `add` appends new products at today's catalog price. Swapping a product is a removal
 * plus an addition. Lines left out are kept as they are, and at least one line must remain.
 */
export const updateIncomingOrderItemsSchema = z
  .object({
    items: z
      .array(
        z.object({
          id: z.number().int().positive(),
          quantity: z.number().int().min(0).max(999),
          note: z.string().trim().max(255).optional().nullable(),
        }),
      )
      .max(100)
      .default([]),
    add: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          quantity: z.number().int().min(1).max(999),
          note: z.string().trim().max(255).optional().nullable(),
        }),
      )
      .max(100)
      .default([]),
  })
  .refine((v) => v.items.length + v.add.length > 0, { message: 'Nothing to update' });

export const chargeIncomingOrderSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHOD),
  cashReceived: z.number().nonnegative().optional(),
});

export type ListWebOrderHistoryQuery = z.infer<typeof listWebOrderHistoryQuerySchema>;
export type ListIncomingOrdersQuery = z.infer<typeof listIncomingOrdersQuerySchema>;
export type AcceptIncomingOrderInput = z.infer<typeof acceptIncomingOrderSchema>;
export type RejectIncomingOrderInput = z.infer<typeof rejectIncomingOrderSchema>;
export type UpdateIncomingOrderItemsInput = z.infer<typeof updateIncomingOrderItemsSchema>;
export type ChargeIncomingOrderInput = z.infer<typeof chargeIncomingOrderSchema>;
