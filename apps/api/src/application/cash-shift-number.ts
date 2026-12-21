import type { Prisma } from '@prisma/client';

/** Next correlative shift number of the tenant (numbers are per tenant; the row id is global). */
export async function nextShiftNumber(tx: Prisma.TransactionClient, tenantId: number): Promise<number> {
  const last = await tx.cashShift.findFirst({
    where: { tenantId },
    orderBy: { shiftNumber: 'desc' },
    select: { shiftNumber: true },
  });
  return (last?.shiftNumber ?? 0) + 1;
}

/** True when the error is a unique-constraint conflict on the tenant's shift number. */
export function isShiftNumberConflict(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || (err as { code?: string }).code !== 'P2002') return false;
  const target = (err as { meta?: { target?: unknown } }).meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((f) => f.includes('shiftNumber') || f.includes('shift_number'));
}
