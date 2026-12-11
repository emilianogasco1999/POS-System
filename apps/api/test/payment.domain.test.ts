import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { amountsMatch, buildSignatureManifest, mapGatewayStatus, parseSignatureHeader } from '../src/domain/payment.js';
import { verifyMercadoPagoSignature } from '../src/infrastructure/mercadopago/webhook-signature.js';

describe('payment domain', () => {
  it('maps provider statuses to attempt statuses', () => {
    expect(mapGatewayStatus('created')).toBe('pending');
    expect(mapGatewayStatus('processed')).toBe('approved');
    expect(mapGatewayStatus('canceled')).toBe('cancelled');
    expect(mapGatewayStatus('expired')).toBe('expired');
    expect(mapGatewayStatus('failed')).toBe('failed');
    expect(mapGatewayStatus('refunded')).toBeNull();
    expect(mapGatewayStatus('action_required')).toBeNull();
    expect(mapGatewayStatus('unknown')).toBeNull();
  });

  it('compares amounts in cents', () => {
    expect(amountsMatch('8500.00', 8500)).toBe(true);
    expect(amountsMatch(8500, 8500.01)).toBe(false);
    expect(amountsMatch(0.1 + 0.2, 0.3)).toBe(true);
  });

  it('builds the manifest with the lowercased data id', () => {
    expect(buildSignatureManifest('ORD01ABC', 'req-1', '1700000000')).toBe(
      'id:ord01abc;request-id:req-1;ts:1700000000;',
    );
  });

  it('parses the signature header', () => {
    expect(parseSignatureHeader('ts=1700,v1=abc')).toEqual({ ts: '1700', v1: 'abc' });
    expect(parseSignatureHeader('v1=abc')).toBeNull();
    expect(parseSignatureHeader(undefined)).toBeNull();
  });

  it('verifies a valid signature and rejects tampered ones', () => {
    const secret = 'whsec';
    const v1 = createHmac('sha256', secret).update('id:ord1;request-id:r1;ts:10;').digest('hex');
    const base = { signatureHeader: `ts=10,v1=${v1}`, requestId: 'r1', dataId: 'ORD1', secret };
    expect(verifyMercadoPagoSignature(base)).toBe(true);
    expect(verifyMercadoPagoSignature({ ...base, dataId: 'ORD2' })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, secret: 'other' })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: 'ts=10,v1=short' })).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, requestId: undefined })).toBe(false);
  });
});
