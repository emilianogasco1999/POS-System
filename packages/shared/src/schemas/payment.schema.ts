import { z } from 'zod';

export const PAYMENT_STATUS = ['pending', 'approved', 'cancelled', 'expired', 'failed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

/** Methods a cashier can charge manually; `mp_qr` is only reached through an approved QR attempt. */
export const MANUAL_PAYMENT_METHOD = ['cash', 'transfer', 'card', 'qr'] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHOD)[number];

/** Body of POST /api/orders/:id/charge (and of the web order charge). */
export const chargeOrderSchema = z.object({
  paymentMethod: z.enum(MANUAL_PAYMENT_METHOD),
  cashReceived: z.number().nonnegative().optional(),
});

/** A Mercado Pago QR attempt as the API returns it. */
export interface PaymentAttempt {
  id: number;
  orderId: number;
  status: PaymentStatus;
  amount: number;
  qrData: string | null;
  expiresAt: string | null;
  approvedAt: string | null;
  /** Money was received but the sale could not be closed; needs a human. */
  needsReview: boolean;
}

export type ChargeOrderInput = z.infer<typeof chargeOrderSchema>;
