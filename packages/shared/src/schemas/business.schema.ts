import { z } from 'zod';

export const slugSchema = z
  .string()
  .trim()
  .min(3, 'Min 3 characters')
  .max(60, 'Max 60 characters')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

/** Digits only, international format without "+" (e.g. 5493815551234). */
export const whatsappNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{8,15}$/, 'Digits only, 8 to 15, without "+" (e.g. 5493815551234)');

export const updateBusinessSettingsSchema = z.object({
  slug: slugSchema.optional(),
  whatsappNumber: whatsappNumberSchema.nullable().optional(),
});

export type UpdateBusinessSettingsInput = z.infer<typeof updateBusinessSettingsSchema>;
