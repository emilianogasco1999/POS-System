import { z } from 'zod';

/** Link (or re-link) a business to Mercado Pago by pasting its access token. */
export const linkMercadoPagoSchema = z.object({
  accessToken: z.string().trim().min(20, 'Access token too short').max(300, 'Access token too long'),
  /** Omitted keeps the stored secret (same Mercado Pago account); null or empty clears it. */
  webhookSecret: z.string().trim().max(200).nullable().optional(),
  store: z.object({
    city: z.string().trim().min(2, 'City is required').max(80),
    state: z.string().trim().min(2, 'State is required').max(80),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
});

export type LinkMercadoPagoInput = z.infer<typeof linkMercadoPagoSchema>;

/** What the API returns about the link. It never includes the token or the webhook secret. */
export interface MercadoPagoLinkStatus {
  linked: boolean;
  tokenLast4: string | null;
  userId: string | null;
  linkedAt: string | null;
  webhookSecretSet: boolean;
  webhookUrl: string;
}
