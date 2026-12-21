import { z } from 'zod';
import { PAYMENT_METHOD } from '../constants/enums.js';
import { pinAuthorizationSchema } from './auth.schema.js';

export const createOrderItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
  note: z.string().trim().max(255).optional().nullable(),
});

export const createOrderSchema = z
  .object({
    cashRegisterId: z.number().int().positive(),
    cashShiftId: z.number().int().positive(),
    paymentMethod: z.enum(PAYMENT_METHOD).default('cash'),
    customerName: z.string().trim().max(80).optional().nullable(),
    /** Keeps the sale open (a comanda charged later) instead of paying it on the spot. */
    deferPayment: z.boolean().default(false),
    items: z.array(createOrderItemSchema).min(1, 'At least one item is required'),
  })
  .superRefine((value, ctx) => {
    if (!value.deferPayment) return;
    // The name is how the cashier finds the comanda again to charge it.
    if (!value.customerName?.trim()) {
      ctx.addIssue({ code: 'custom', path: ['customerName'], message: 'A comanda needs a name (e.g. "Mesa 4")' });
    }
    if (value.paymentMethod === 'mp_qr') {
      ctx.addIssue({ code: 'custom', path: ['paymentMethod'], message: 'A comanda is charged later; do not pick a method yet' });
    }
  });

export const addOrderItemsSchema = z.object({
  items: z.array(createOrderItemSchema).min(1, 'At least one item is required'),
});

export const voidOrderSchema = z.object({
  reason: z.string().trim().max(255).optional().nullable(),
  authorization: pinAuthorizationSchema.optional(),
});

export type AddOrderItemsInput = z.infer<typeof addOrderItemsSchema>;
export type CreateOrderItemInput = z.infer<typeof createOrderItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type VoidOrderInput = z.infer<typeof voidOrderSchema>;
