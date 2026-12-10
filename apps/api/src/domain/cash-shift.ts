export function computeExpectedCash(input: {
  openingCash: number;
  paidCashSales: number;
  movementsIn: number;
  movementsOut: number;
}): number {
  return input.openingCash + input.paidCashSales + input.movementsIn - input.movementsOut;
}

export function computeCashDifference(declaredCash: number, expectedCash: number): number {
  return declaredCash - expectedCash;
}
