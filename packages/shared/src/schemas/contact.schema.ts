import { z } from 'zod';

export const CONTACT_PLANS = ['estandar', 'premium'] as const;
export const CONTACT_REQUEST_TYPES = ['demo', 'contratar'] as const;

export const contactRequestSchema = z.object({
  firstName: z.string().trim().min(2, 'First name is required').max(60),
  lastName: z.string().trim().max(60).optional().default(''),
  businessName: z.string().trim().min(2, 'Business name is required').max(100),
  email: z.string().trim().email('Invalid email').max(120),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .regex(/^[0-9+\-\s]*$/, 'Phone may only contain digits, spaces, + and -')
    .optional()
    .default(''),
  plan: z.enum(CONTACT_PLANS).optional(),
  requestType: z.enum(CONTACT_REQUEST_TYPES).default('demo'),
  message: z.string().trim().max(1000).optional().default(''),
  /** Honeypot: real people never see this field, so any value means a bot. */
  website: z.string().max(200).optional().default(''),
});

export type ContactRequestInput = z.infer<typeof contactRequestSchema>;
export type ContactRequestFormInput = z.input<typeof contactRequestSchema>;
