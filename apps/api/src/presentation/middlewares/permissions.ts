import type { NextFunction, Request, Response } from 'express';
import { canOperateCaja, pinAuthorizationSchema, type Permission } from '@tano/shared';
import { verifyTenantProfilePin } from '../../infrastructure/auth/pin-verifier.js';
import { AppError } from './error-handler.js';

export function hasOperatorPermission(req: Request, ...anyOf: Permission[]): boolean {
  if (req.isSystemAdmin) return true;
  return anyOf.some((perm) => req.operatorPermissions.has(perm));
}

/** Requires the active operator to hold at least one of the specified permissions. */
export function requirePermission(...anyOf: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!hasOperatorPermission(req, ...anyOf)) {
      throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
    }
    next();
  };
}

/** Requires the operator to be able to operate Caja: see `canOperateCaja`. */
export function requireCajaAccess(req: Request, _res: Response, next: NextFunction): void {
  if (!req.isSystemAdmin && !canOperateCaja((perm) => req.operatorPermissions.has(perm))) {
    throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
  }
  next();
}

/**
 * Allows the action if the active operator holds `permission`, or if `req.body.authorization`
 * provides a valid PIN from another operator in the same tenant who holds `permission`.
 * Sets `req.authorizedById` when authorized via PIN override.
 */
export function requirePermissionOrPin(permission: Permission) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (hasOperatorPermission(req, permission)) {
      req.authorizedById = null;
      next();
      return;
    }

    const rawAuth = (req.body as { authorization?: unknown } | undefined)?.authorization;
    const parsed = pinAuthorizationSchema.safeParse(rawAuth);
    if (!parsed.success) {
      throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
    }

    const authorizer = await verifyTenantProfilePin(
      req.tenantId,
      parsed.data.profileId,
      parsed.data.pin,
      'Invalid supervisor PIN',
    );

    if (!authorizer.isSystemRole && !authorizer.permissions.includes(permission)) {
      throw new AppError(
        403,
        'Authorizing user does not have the required permission',
        'PERMISSION_REQUIRED',
      );
    }

    req.authorizedById = authorizer.id;
    next();
  };
}

