import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  buildSignatureManifest,
  parseSignatureHeader,
  type MercadoPagoSignatureInput,
} from '../../domain/payment.js';

/** Verifies the `x-signature` of a Mercado Pago webhook (HMAC-SHA256 of the manifest, constant-time compare). */
export function verifyMercadoPagoSignature(input: MercadoPagoSignatureInput): boolean {
  const parsed = parseSignatureHeader(input.signatureHeader);
  if (!parsed || !input.requestId || !input.dataId) return false;
  const expected = createHmac('sha256', input.secret)
    .update(buildSignatureManifest(input.dataId, input.requestId, parsed.ts))
    .digest('hex');
  const given = Buffer.from(parsed.v1, 'utf8');
  const wanted = Buffer.from(expected, 'utf8');
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
