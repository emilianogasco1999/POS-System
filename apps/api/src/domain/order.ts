/** Trims an item note or order reason and normalizes empty strings to null. */
export function normalizeItemNote(note?: string | null): string | null {
  const trimmed = note?.trim();
  return trimmed ? trimmed : null;
}

/** Validates whether an order in the given status and shift status can be voided. */
export function canVoidOrder(input: {
  status: string;
  cashShiftStatus: string;
}): { ok: true } | { ok: false; reason: string } {
  if (input.status !== 'open' && input.status !== 'paid') {
    return { ok: false, reason: `Order is ${input.status} and cannot be voided` };
  }
  if (input.cashShiftStatus !== 'open') {
    return { ok: false, reason: 'Cannot void an order from a closed cash shift' };
  }
  return { ok: true };
}
