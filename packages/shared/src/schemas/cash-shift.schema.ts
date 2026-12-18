import { z } from 'zod';
import { CASH_MOVEMENT_TYPE } from '../constants/enums.js';
import { pinAuthorizationSchema } from './auth.schema.js';

export const openCashShiftSchema = z.object({
  cashRegisterId: z.number().int().positive(),
  openingCash: z.number().nonnegative('Opening cash must be >= 0').default(0),
  notes: z.string().trim().max(500).optional().nullable(),
  /** ISO datetime when the cashier expects to end the shift (informational reminder). */
  plannedEndAt: z.string().datetime().optional().nullable(),
});

export const closeCashShiftSchema = z.object({
  declaredCash: z.number().nonnegative('Declared cash must be >= 0'),
  notes: z.string().trim().max(500).optional().nullable(),
  authorization: pinAuthorizationSchema.optional(),
});

export const createCashMovementSchema = z.object({
  type: z.enum(CASH_MOVEMENT_TYPE),
  amount: z.number().positive('Amount must be > 0'),
  reason: z.string().trim().min(1, 'Reason is required').max(255),
  authorization: pinAuthorizationSchema.optional(),
});

const businessDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

/**
 * Query of the shifts history: business days (inclusive) and an optional cash register.
 * `closed` (default) lists closed shifts in the range; `all` adds every open shift as well.
 */
export const listCashShiftsQuerySchema = z.object({
  status: z.enum(['closed', 'all']).default('closed'),
  from: businessDaySchema.optional(),
  to: businessDaySchema.optional(),
  cashRegisterId: z.coerce.number().int().positive().optional(),
});

export type OpenCashShiftInput = z.infer<typeof openCashShiftSchema>;
export type CloseCashShiftInput = z.infer<typeof closeCashShiftSchema>;
export type CreateCashMovementInput = z.infer<typeof createCashMovementSchema>;
