import { z } from 'zod';

export const createCashRegisterSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
  isActive: z.boolean().optional().default(true),
});

export const updateCashRegisterSchema = createCashRegisterSchema.partial();

export type CreateCashRegisterInput = z.infer<typeof createCashRegisterSchema>;
export type UpdateCashRegisterInput = z.infer<typeof updateCashRegisterSchema>;

