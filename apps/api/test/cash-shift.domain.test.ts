import { describe, expect, it } from 'vitest';
import { computeCashDifference, computeExpectedCash } from '../src/domain/cash-shift.js';

describe('cash shift domain', () => {
  it('computes expected cash including paid cash sales and movements', () => {
    expect(
      computeExpectedCash({
        openingCash: 20000,
        paidCashSales: 12000,
        movementsIn: 3000,
        movementsOut: 5000,
      }),
    ).toBe(30000);
  });

  it('computes cash difference as declared minus expected', () => {
    expect(computeCashDifference(29500, 30000)).toBe(-500);
    expect(computeCashDifference(30500, 30000)).toBe(500);
  });
});
