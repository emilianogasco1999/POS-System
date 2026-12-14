import { z } from 'zod';
import { SUBSCRIPTION_STATUS, TENANT_PLAN } from '../constants/enums.js';
import { slugSchema, whatsappNumberSchema } from './business.schema.js';

const pinSchema = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits');

export const createPlatformTenantSchema = z.object({
  businessName: z.string().trim().min(1, 'Business name is required').max(120, 'Max 120 characters'),
  email: z.string().trim().email('Invalid email address').max(150, 'Max 150 characters'),
  password: z.string().min(8, 'Min 8 characters').max(100, 'Max 100 characters'),
  slug: slugSchema,
  whatsappNumber: whatsappNumberSchema.nullable().optional(),
  plan: z.enum(TENANT_PLAN),
  maxCashRegisters: z.number().int().min(1).max(20).optional(),
  adminName: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
  adminPin: pinSchema,
});

export const createPlatformAdminProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Max 80 characters'),
  pin: pinSchema,
});

export const resetProfilePinSchema = z.object({
  pin: pinSchema,
});

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

/** Partial update of a tenant by the platform admin. Dates are calendar days; `null` clears one. */
export const updatePlatformTenantSchema = z
  .object({
    businessName: z.string().trim().min(1, 'Business name is required').max(120, 'Max 120 characters'),
    whatsappNumber: whatsappNumberSchema.nullable(),
    plan: z.enum(TENANT_PLAN),
    subscriptionStatus: z.enum(SUBSCRIPTION_STATUS),
    maxCashRegisters: z.number().int().min(1).max(20),
    subscriptionStartsAt: dateOnly.nullable(),
    subscriptionEndsAt: dateOnly.nullable(),
    internalNotes: z.string().trim().max(2000, 'Max 2000 characters').nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/** Partial update of a profile by the platform admin: switch it on or off, or change its role. */
export const updatePlatformProfileSchema = z
  .object({
    isActive: z.boolean(),
    roleId: z.number().int().positive(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export type CreatePlatformTenantInput = z.infer<typeof createPlatformTenantSchema>;
export type CreatePlatformAdminProfileInput = z.infer<typeof createPlatformAdminProfileSchema>;
export type ResetProfilePinInput = z.infer<typeof resetProfilePinSchema>;
export type UpdatePlatformTenantInput = z.infer<typeof updatePlatformTenantSchema>;
export type UpdatePlatformProfileInput = z.infer<typeof updatePlatformProfileSchema>;
