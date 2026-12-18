import { z } from 'zod';
import { MANUAL_PAYMENT_METHOD } from './payment.schema.js';

export const WEB_ORDER_FULFILLMENT = ['pickup', 'delivery'] as const;

export const createWebOrderItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(99),
  note: z.string().trim().max(255).optional().nullable(),
});

export const createWebOrderSchema = z
  .object({
    customerName: z.string().trim().min(2, 'Name is required').max(80),
    customerPhone: z
      .string()
      .trim()
      .min(6, 'Phone is required')
      .max(30)
      .regex(/^[0-9+\-\s]+$/, 'Phone may only contain digits, spaces, + and -'),
    fulfillment: z.enum(WEB_ORDER_FULFILLMENT),
    deliveryAddress: z.string().trim().max(255).optional().nullable(),
    customerNote: z.string().trim().max(255).optional().nullable(),
    paymentMethod: z.enum(MANUAL_PAYMENT_METHOD).optional().default('cash'),
    cashPaidWith: z.number().positive().max(10_000_000).optional().nullable(),
    items: z.array(createWebOrderItemSchema).min(1, 'At least one item is required').max(50),
  })
  .superRefine((value, ctx) => {
    if (value.fulfillment === 'delivery' && !value.deliveryAddress) {
      ctx.addIssue({ code: 'custom', path: ['deliveryAddress'], message: 'Delivery address is required' });
    }
  });

export type CreateWebOrderInput = z.infer<typeof createWebOrderSchema>;
