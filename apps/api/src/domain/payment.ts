import type { GatewayOrderStatus } from '../application/payment-gateway.js';

export type PaymentAttemptStatus = 'pending' | 'approved' | 'cancelled' | 'expired' | 'failed';

/**
 * Maps the provider order status to the status of our payment attempt.
 * Returns null when the provider status says nothing actionable (refunded, action_required,
 * unknown): the attempt stays as it is.
 */
export function mapGatewayStatus(status: GatewayOrderStatus): PaymentAttemptStatus | null {
  switch (status) {
    case 'created':
      return 'pending';
    case 'processed':
      return 'approved';
    case 'canceled':
      return 'cancelled';
    case 'expired':
      return 'expired';
    case 'failed':
      return 'failed';
    default:
      return null;
  }
}

/** True when the provider confirmed exactly the amount of the attempt (compared in cents). */
export function amountsMatch(expected: number | string, actual: number | string): boolean {
  const a = Math.round(Number(expected) * 100);
  const b = Math.round(Number(actual) * 100);
  return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

export interface MercadoPagoSignatureInput {
  /** Raw `x-signature` header: `ts=...,v1=...`. */
  signatureHeader: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
  secret: string;
}

/** Builds the manifest Mercado Pago signs: `id:<data.id lowercased>;request-id:<x-request-id>;ts:<ts>;`. */
export function buildSignatureManifest(dataId: string, requestId: string, ts: string): string {
  return `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
}

/** Splits `ts=...,v1=...` into its parts; null when malformed. */
export function parseSignatureHeader(header: string | undefined): { ts: string; v1: string } | null {
  if (!header) return null;
  let ts: string | undefined;
  let v1: string | undefined;
  for (const part of header.split(',')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'v1') v1 = value;
  }
  return ts && v1 ? { ts, v1 } : null;
}
