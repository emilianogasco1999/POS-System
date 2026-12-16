import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ override: true });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  /** Number of reverse-proxy hops in front of the API (1 behind Coolify/Traefik, 0 when exposed directly). */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /** Overrides cookie Secure flag; defaults to true in production and false otherwise. Set false only for HTTP-only sslip.io testing. */
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  /** Base64 of 32 bytes (AES-256-GCM key for stored Mercado Pago credentials). Without it, linking answers 503. */
  MP_CREDENTIALS_KEY: z.string().min(1).optional(),
  MP_API_BASE_URL: z.string().url().default('https://api.mercadopago.com'),
  /** Public base URL of this API, used to show the webhook URL to paste in Mercado Pago. */
  PUBLIC_API_URL: z.string().url().optional(),
  /** Resend API key. Without it, the landing contact form answers 503. */
  RESEND_API_KEY: z.string().min(1).optional(),
  RESEND_API_BASE_URL: z.string().url().default('https://api.resend.com'),
  /** Sender. The default only works for the Resend account owner; use a verified domain in production. */
  MAIL_FROM: z.string().min(1).default('Tano <onboarding@resend.dev>'),
  /** Inbox that receives the landing contact requests. */
  CONTACT_TO_EMAIL: z.string().email().default('powerlinktechnology.app@gmail.com'),
});

export function resolveCookieSecure(config: { NODE_ENV: string; COOKIE_SECURE?: boolean }): boolean {
  return config.COOKIE_SECURE ?? config.NODE_ENV === 'production';
}

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
