import { z } from 'zod';
import { PAYMENT_METHOD } from '../constants/enums.js';

export const createOrderItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
});

export const createOrderSchema = z.object({
  barId: z.number().int().positive(),
  cashShiftId: z.number().int().positive(),
  paymentMethod: z.enum(PAYMENT_METHOD).default('cash'),
  items: z.array(createOrderItemSchema).min(1, 'At least one item is required'),
});

export type CreateOrderItemInput = z.infer<typeof createOrderItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
