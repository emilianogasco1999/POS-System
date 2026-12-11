import { z } from 'zod';

export const tenantLoginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(4, 'Password is required'),
});

export const pinLoginSchema = z.object({
  profileId: z.number().int().positive(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits'),
});

export const pinAuthorizationSchema = z.object({
  profileId: z.number().int().positive(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits'),
});

export type TenantLoginInput = z.infer<typeof tenantLoginSchema>;
export type PinLoginInput = z.infer<typeof pinLoginSchema>;
export type PinAuthorizationInput = z.infer<typeof pinAuthorizationSchema>;

export const platformLoginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export type PlatformLoginInput = z.infer<typeof platformLoginSchema>;
