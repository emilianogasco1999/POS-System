import { z } from 'zod';

export const createBarSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
  isActive: z.boolean().optional().default(true),
});

export const updateBarSchema = createBarSchema.partial();

export type CreateBarInput = z.infer<typeof createBarSchema>;
export type UpdateBarInput = z.infer<typeof updateBarSchema>;
