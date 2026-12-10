import { z } from 'zod';
import { PERMISSIONS } from '../constants/permissions.js';

export const createRoleSchema = z.object({
  name: z.string().trim().min(1, 'Role name is required').max(60, 'Max 60 characters'),
  permissions: z.array(z.enum(PERMISSIONS)).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(1, 'Role name is required').max(60, 'Max 60 characters').optional(),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

