import { describe, expect, it } from 'vitest';
import { canVoidOrder, normalizeItemNote } from '../src/domain/order.js';

describe('order domain', () => {
  it('normalizes item notes to trimmed string or null', () => {
    expect(normalizeItemNote('  sin cebolla  ')).toBe('sin cebolla');
    expect(normalizeItemNote('   ')).toBeNull();
    expect(normalizeItemNote(undefined)).toBeNull();
    expect(normalizeItemNote(null)).toBeNull();
  });

  it('allows voiding paid or open orders in an open shift and rejects cancelled or closed shift', () => {
    expect(canVoidOrder({ status: 'paid', cashShiftStatus: 'open' })).toEqual({ ok: true });
    expect(canVoidOrder({ status: 'open', cashShiftStatus: 'open' })).toEqual({ ok: true });
    expect(canVoidOrder({ status: 'cancelled', cashShiftStatus: 'open' }).ok).toBe(false);
    expect(canVoidOrder({ status: 'paid', cashShiftStatus: 'closed' }).ok).toBe(false);
  });
});
