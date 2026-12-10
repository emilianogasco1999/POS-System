import { z } from 'zod';

export const createDrinkSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Max 120 characters'),
  description: z.string().trim().max(500).optional().nullable(),
  price: z.number().nonnegative('Price must be >= 0'),
  imageUrl: z.string().url('Invalid image URL').max(500).optional().nullable(),
  isAvailable: z.boolean().optional().default(true),
});

export const updateDrinkSchema = createDrinkSchema.partial();

export type CreateDrinkInput = z.infer<typeof createDrinkSchema>;
export type UpdateDrinkInput = z.infer<typeof updateDrinkSchema>;
