import { Router, type Router as ExpressRouter } from 'express';
import { createRoleSchema, updateRoleSchema } from '@tano/shared';
import { canModifyRole, resolveEffectivePermissions } from '../../domain/permissions.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const rolesRouter: ExpressRouter = Router();

function formatRole(role: {
  id: number;
  name: string;
  isSystem: boolean;
  createdAt: Date;
  permissions: Array<{ permission: string }>;
}) {
  return {
    id: role.id,
    name: role.name,
    isSystem: role.isSystem,
    createdAt: role.createdAt,
    permissions: Array.from(
      resolveEffectivePermissions({
        isSystem: role.isSystem,
        permissions: role.permissions.map((p) => p.permission),
      }),
    ),
  };
}

rolesRouter.get('/', requirePermission('settings.roles', 'settings.users'), async (req, res) => {
  const roles = await prisma.role.findMany({
    where: { tenantId: req.tenantId },
    include: { permissions: { select: { permission: true } } },
    orderBy: { id: 'asc' },
  });

  res.json({ data: roles.map(formatRole) });
});

rolesRouter.post(
  '/',
  requirePermission('settings.roles'),
  validateRequest(createRoleSchema),
  async (req, res) => {
    const { name, permissions } = req.body as { name: string; permissions: string[] };
    const uniquePerms = [...new Set(permissions)];

    const created = await prisma.role.create({
      data: {
        tenantId: req.tenantId,
        name,
        isSystem: false,
        permissions: {
          create: uniquePerms.map((permission) => ({ permission })),
        },
      },
      include: { permissions: { select: { permission: true } } },
    });

    res.status(201).json({ data: formatRole(created) });
  },
);

rolesRouter.patch(
  '/:id',
  requirePermission('settings.roles'),
  validateRequest(updateRoleSchema),
  async (req, res) => {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid role ID');

    const existing = await prisma.role.findFirst({ where: { id, tenantId: req.tenantId } });
    if (!existing) throw new AppError(404, 'Role not found');
    if (!canModifyRole(existing)) {
      throw new AppError(403, 'The Administrador role cannot be edited');
    }

    const { name, permissions } = req.body as { name?: string; permissions?: string[] };
    const updated = await prisma.$transaction(async (tx) => {
      if (permissions !== undefined) {
        const uniquePerms = [...new Set(permissions)];
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        if (uniquePerms.length > 0) {
          await tx.rolePermission.createMany({
            data: uniquePerms.map((permission) => ({ roleId: id, permission })),
          });
        }
      }

      return tx.role.update({
        where: { id },
        data: name !== undefined ? { name } : {},
        include: { permissions: { select: { permission: true } } },
      });
    });

    res.json({ data: formatRole(updated) });
  },
);

