import type { NextFunction, Request, Response } from 'express';
import type { TenantPlan } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from './error-handler.js';

const PLAN_RANK: Record<TenantPlan, number> = { standard: 0, premium: 1 };

/**
 * Blocks the route unless the session business has at least `plan`.
 * The plan is read on every request, so a plan change applies without a new login.
 */
export function requirePlan(plan: TenantPlan) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.tenantId }, select: { plan: true } });
    if (!tenant) throw new AppError(401, 'Authentication required', 'SESSION_REQUIRED');
    if (PLAN_RANK[tenant.plan] < PLAN_RANK[plan]) {
      throw new AppError(403, `This feature requires the ${plan} plan`, 'PLAN_REQUIRED');
    }
    next();
  };
}
