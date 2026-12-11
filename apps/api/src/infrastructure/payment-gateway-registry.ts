import type { PaymentGateway } from '../application/payment-gateway.js';
import { env } from '../config/env.js';
import { createMercadoPagoGateway } from './mercadopago/mercadopago-gateway.js';

let override: PaymentGateway | null = null;
let real: PaymentGateway | null = null;

/** The gateway routes must use. Tests replace it with `setPaymentGatewayForTests`. */
export function getPaymentGateway(): PaymentGateway {
  if (override) return override;
  real ??= createMercadoPagoGateway(env.MP_API_BASE_URL);
  return real;
}

/** Swaps in a fake (or restores the real one with null). Tests only. */
export function setPaymentGatewayForTests(gateway: PaymentGateway | null): void {
  override = gateway;
}
