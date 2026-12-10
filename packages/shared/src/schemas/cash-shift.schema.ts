import { z } from 'zod';

export const openCashShiftSchema = z.object({
  barId: z.number().int().positive(),
  openedById: z.number().int().positive(),
  openingCash: z.number().nonnegative('Opening cash must be >= 0').default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const closeCashShiftSchema = z.object({
  closedById: z.number().int().positive(),
  declaredCash: z.number().nonnegative('Declared cash must be >= 0'),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type OpenCashShiftInput = z.infer<typeof openCashShiftSchema>;
export type CloseCashShiftInput = z.infer<typeof closeCashShiftSchema>;
