import { z } from 'zod';
import { PRODUCT_STATION } from '../constants/enums.js';

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
  sortOrder: z.number().int().nonnegative().optional().default(0),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Max 120 characters'),
  description: z.string().trim().max(500).optional().nullable(),
  price: z.number().nonnegative('Price must be >= 0'),
  categoryId: z.number().int().positive('Category is required'),
  station: z.enum(PRODUCT_STATION),
  imageUrl: z.string().url('Invalid image URL').max(500).optional().nullable(),
  isAvailable: z.boolean().optional().default(true),
});

export const updateProductSchema = createProductSchema.partial();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
