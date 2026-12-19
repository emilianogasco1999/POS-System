import bcrypt from 'bcryptjs';
import { closeEventStreams } from './events.routes.js';
import { Router, type Router as ExpressRouter } from 'express';
import { z } from 'zod';
import {
  PERMISSIONS,
  createProfileSchema,
  pinAuthorizationSchema,
  pinLoginSchema,
  updateProfileSchema,
} from '@tano/shared';
import { reserveAdminSlot } from '../../application/roles/admin-limit.js';
import { resolveEffectivePermissions } from '../../domain/permissions.js';
import { verifyTenantProfilePin } from '../../infrastructure/auth/pin-verifier.js';
import { setSessionProfile } from '../../infrastructure/auth/session-store.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { pinLimiter } from '../middlewares/rate-limiter.js';
import { requireOperator } from '../middlewares/session.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const profilesRouter: ExpressRouter = Router();

const authorizePinSchema = pinAuthorizationSchema.extend({
  permission: z.enum(PERMISSIONS),
});

function formatProfileRow(profile: {
  id: number;
  name: string;
  roleId: number;
  isActive: boolean;
  createdAt: Date;
  role: { name: string };
}) {
  return {
    id: profile.id,
    name: profile.name,
    roleId: profile.roleId,
    role: profile.role.name,
    isActive: profile.isActive,
    createdAt: profile.createdAt,
  };
}

/** Lists active operator profiles for the login picker, or all profiles when requested by a user manager. */
profilesRouter.get('/', async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  if (includeInactive) {
    if (req.profileId === null) throw new AppError(401, 'Operator PIN login required', 'OPERATOR_REQUIRED');
    if (!req.isSystemAdmin && !req.operatorPermissions.has('settings.users')) {
      throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
    }
  }

  const profiles = await prisma.profile.findMany({
    where: {
      tenantId: req.tenantId,
      ...(includeInactive ? {} : { isActive: true }),
    },
    select: {
      id: true,
      name: true,
      roleId: true,
      isActive: true,
      createdAt: true,
      role: { select: { name: true } },
    },
    orderBy: { id: 'asc' },
  });
  res.json({ data: profiles.map(formatProfileRow) });
});

profilesRouter.get('/me', requireOperator, async (req, res) => {
  const profile = await prisma.profile.findFirst({
    where: { id: req.profileId!, tenantId: req.tenantId, isActive: true },
    include: {
      role: {
        include: {
          permissions: { select: { permission: true } },
        },
      },
    },
  });
  if (!profile) throw new AppError(401, 'Operator PIN login required', 'OPERATOR_REQUIRED');

  res.json({
    data: {
      id: profile.id,
      tenantId: profile.tenantId,
      name: profile.name,
      roleId: profile.role.id,
      role: profile.role.name,
      isSystemRole: profile.role.isSystem,
      permissions: Array.from(
        resolveEffectivePermissions({
          isSystem: profile.role.isSystem,
          permissions: profile.role.permissions.map((p) => p.permission),
        }),
      ),
    },
  });
});

profilesRouter.post(
  '/pin-login',
  pinLimiter,
  validateRequest(pinLoginSchema),
  async (req, res) => {
    const { profileId, pin } = req.body as { profileId: number; pin: string };
    const verified = await verifyTenantProfilePin(req.tenantId, profileId, pin);
    await setSessionProfile(req.sessionId, verified.id);
    res.json({ data: verified });
  },
);

profilesRouter.post(
  '/authorize-pin',
  requireOperator,
  pinLimiter,
  validateRequest(authorizePinSchema),
  async (req, res) => {
    const { profileId, pin, permission } = req.body as z.infer<typeof authorizePinSchema>;
    const authorizer = await verifyTenantProfilePin(
      req.tenantId,
      profileId,
      pin,
      'Invalid supervisor PIN',
    );
    if (!authorizer.isSystemRole && !authorizer.permissions.includes(permission)) {
      throw new AppError(
        403,
        'Authorizing user does not have the required permission',
        'PERMISSION_REQUIRED',
      );
    }

    res.json({
      data: {
        id: authorizer.id,
        name: authorizer.name,
        authorized: true,
      },
    });
  },
);

profilesRouter.post('/logout', async (req, res) => {
  await setSessionProfile(req.sessionId, null);
  closeEventStreams(req.sessionId);
  res.status(204).end();
});

profilesRouter.post(
  '/',
  requireOperator,
  requirePermission('settings.users'),
  validateRequest(createProfileSchema),
  async (req, res) => {
    const { name, roleId, pin, isActive } = req.body as {
      name: string;
      roleId: number;
      pin: string;
      isActive: boolean;
    };

    const role = await prisma.role.findFirst({ where: { id: roleId, tenantId: req.tenantId } });
    if (!role) throw new AppError(404, 'Role not found');

    const pinHash = await bcrypt.hash(pin, 10);
    const created = await prisma.$transaction(async (tx) => {
      if (role.isSystem) await reserveAdminSlot(tx, req.tenantId);
      return tx.profile.create({
        data: {
          tenantId: req.tenantId,
          name,
          roleId,
          pinHash,
          isActive,
        },
        select: {
          id: true,
          name: true,
          roleId: true,
          isActive: true,
          createdAt: true,
          role: { select: { name: true } },
        },
      });
    });

    res.status(201).json({ data: formatProfileRow(created) });
  },
);

profilesRouter.patch(
  '/:id',
  requireOperator,
  requirePermission('settings.users'),
  validateRequest(updateProfileSchema),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid profile ID');

    const existing = await prisma.profile.findFirst({
      where: { id, tenantId: req.tenantId },
      include: { role: { select: { isSystem: true } } },
    });
    if (!existing) throw new AppError(404, 'Profile not found');

    const { name, roleId, pin, isActive } = req.body as {
      name?: string;
      roleId?: number;
      pin?: string;
      isActive?: boolean;
    };

    // Becoming an administrator takes a place of the plan; staying one does not.
    let takesAdminSlot = false;
    if (roleId !== undefined) {
      const role = await prisma.role.findFirst({ where: { id: roleId, tenantId: req.tenantId } });
      if (!role) throw new AppError(404, 'Role not found');
      takesAdminSlot = role.isSystem && !existing.role.isSystem;
    }

    const pinHash = pin !== undefined ? await bcrypt.hash(pin, 10) : undefined;
    const updated = await prisma.$transaction(async (tx) => {
      if (takesAdminSlot) await reserveAdminSlot(tx, req.tenantId);
      return tx.profile.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(roleId !== undefined ? { roleId } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
          ...(pinHash !== undefined ? { pinHash, failedPinAttempts: 0, lockedUntil: null } : {}),
        },
        select: {
          id: true,
          name: true,
          roleId: true,
          isActive: true,
          createdAt: true,
          role: { select: { name: true } },
        },
      });
    });

    res.json({ data: formatProfileRow(updated) });
  },
);
