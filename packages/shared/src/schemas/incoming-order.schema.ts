import { z } from 'zod';
import { PAYMENT_METHOD } from '../constants/enums.js';

export const listIncomingOrdersQuerySchema = z.object({
  status: z.enum(['pending', 'open']).optional(),
});

export const acceptIncomingOrderSchema = z.object({
  cashRegisterId: z.number().int().positive(),
});

export const rejectIncomingOrderSchema = z.object({
  reason: z.string().trim().max(255).optional().nullable(),
});

export const chargeIncomingOrderSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHOD),
  cashReceived: z.number().nonnegative().optional(),
});

export type ListIncomingOrdersQuery = z.infer<typeof listIncomingOrdersQuerySchema>;
export type AcceptIncomingOrderInput = z.infer<typeof acceptIncomingOrderSchema>;
export type RejectIncomingOrderInput = z.infer<typeof rejectIncomingOrderSchema>;
export type ChargeIncomingOrderInput = z.infer<typeof chargeIncomingOrderSchema>;
