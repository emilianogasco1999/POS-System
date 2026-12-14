import { Router, type Router as ExpressRouter } from 'express';
import {
  createPlatformAdminProfileSchema,
  createPlatformTenantSchema,
  resetProfilePinSchema,
  updatePlatformProfileSchema,
  updatePlatformTenantSchema,
  type CreatePlatformAdminProfileInput,
  type CreatePlatformTenantInput,
  type ResetProfilePinInput,
  type UpdatePlatformProfileInput,
  type UpdatePlatformTenantInput,
} from '@tano/shared';
import {
  createTenant,
  createTenantAdmin,
  getTenantDetail,
  listTenants,
  parseProfileId,
  parseTenantId,
  resetProfilePin,
  updateTenant,
  updateTenantProfile,
} from '../../application/platform/tenants.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const platformTenantsRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/platform/tenants:
 *   get:
 *     tags: [Platform]
 *     summary: List tenants, newest first
 *     responses:
 *       200:
 *         description: Tenants with plan, subscription status and profile count
 *       401:
 *         description: No platform session
 */
platformTenantsRouter.get('/', async (_req, res) => {
  res.json({ data: await listTenants() });
});

/**
 * @openapi
 * /api/platform/tenants:
 *   post:
 *     tags: [Platform]
 *     summary: Create a tenant with base roles, "Caja Principal" and its first Administrador profile
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [businessName, email, password, slug, plan, adminName, adminPin]
 *             properties:
 *               businessName: { type: string }
 *               email: { type: string }
 *               password: { type: string, minLength: 8 }
 *               slug: { type: string }
 *               whatsappNumber: { type: string, nullable: true }
 *               plan: { type: string, enum: [standard, premium] }
 *               maxCashRegisters: { type: integer, minimum: 1, maximum: 20 }
 *               adminName: { type: string }
 *               adminPin: { type: string, example: "1234" }
 *     responses:
 *       201:
 *         description: Tenant and admin profile created
 *       400:
 *         description: Validation failed
 *       409:
 *         description: Email or slug already in use
 */
platformTenantsRouter.post('/', validateRequest(createPlatformTenantSchema), async (req, res) => {
  res.status(201).json({ data: await createTenant(req.body as CreatePlatformTenantInput) });
});

/**
 * @openapi
 * /api/platform/tenants/{id}:
 *   get:
 *     tags: [Platform]
 *     summary: Tenant detail with profiles and cash register count
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200:
 *         description: Tenant and its profiles (locked flag, failed attempts)
 *       404:
 *         description: Tenant not found
 */
platformTenantsRouter.get('/:id', async (req, res) => {
  res.json({ data: await getTenantDetail(parseTenantId(req.params.id)) });
});

/**
 * @openapi
 * /api/platform/tenants/{id}/admins:
 *   post:
 *     tags: [Platform]
 *     summary: Add a profile with the Administrador role
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, pin]
 *             properties:
 *               name: { type: string }
 *               pin: { type: string, example: "1234" }
 *     responses:
 *       201:
 *         description: Profile created
 *       404:
 *         description: Tenant not found
 *       409:
 *         description: Tenant has no Administrador role
 */
platformTenantsRouter.post('/:id/admins', validateRequest(createPlatformAdminProfileSchema), async (req, res) => {
  const profile = await createTenantAdmin(parseTenantId(req.params.id), req.body as CreatePlatformAdminProfileInput);
  res.status(201).json({ data: profile });
});

/**
 * @openapi
 * /api/platform/tenants/{id}/profiles/{profileId}/reset-pin:
 *   post:
 *     tags: [Platform]
 *     summary: Set a new PIN, clear the lock and detach the profile from every session
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: profileId, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [pin]
 *             properties:
 *               pin: { type: string, example: "1234" }
 *     responses:
 *       200:
 *         description: PIN reset
 *       404:
 *         description: Profile not found in this tenant
 */
platformTenantsRouter.post(
  '/:id/profiles/:profileId/reset-pin',
  validateRequest(resetProfilePinSchema),
  async (req, res) => {
    const { pin } = req.body as ResetProfilePinInput;
    await resetProfilePin(parseTenantId(req.params.id), parseProfileId(req.params.profileId), pin);
    res.json({ data: { ok: true } });
  },
);

/**
 * @openapi
 * /api/platform/tenants/{id}:
 *   patch:
 *     tags: [Platform]
 *     summary: Edit a tenant (data, plan, subscription status and dates)
 *     description: >
 *       Every field is optional. Dates are YYYY-MM-DD or null; the end date is informational and never blocks the bar.
 *       Status `cancelled` blocks the bar's login and public menu. Lowering the plan keeps existing administrators.
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               businessName: { type: string }
 *               whatsappNumber: { type: string, nullable: true }
 *               plan: { type: string, enum: [standard, premium] }
 *               subscriptionStatus: { type: string, enum: [trial, active, past_due, cancelled] }
 *               maxCashRegisters: { type: integer, minimum: 1, maximum: 20 }
 *               subscriptionStartsAt: { type: string, format: date, nullable: true }
 *               subscriptionEndsAt: { type: string, format: date, nullable: true }
 *               internalNotes: { type: string, nullable: true }
 *     responses:
 *       200:
 *         description: Updated tenant detail
 *       400:
 *         description: Validation failed or end date before start date
 *       404:
 *         description: Tenant not found
 *       409:
 *         description: Register limit below the registers already created (CASH_REGISTERS_OVER_LIMIT)
 */
platformTenantsRouter.patch('/:id', validateRequest(updatePlatformTenantSchema), async (req, res) => {
  res.json({ data: await updateTenant(parseTenantId(req.params.id), req.body as UpdatePlatformTenantInput) });
});

/**
 * @openapi
 * /api/platform/tenants/{id}/profiles/{profileId}:
 *   patch:
 *     tags: [Platform]
 *     summary: Switch a profile on or off, or change its role
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: profileId, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               isActive: { type: boolean }
 *               roleId: { type: integer }
 *     responses:
 *       200:
 *         description: Updated profile
 *       404:
 *         description: Profile or role not found in this tenant
 *       409:
 *         description: Plan administrator limit reached (ADMIN_LIMIT_REACHED)
 */
platformTenantsRouter.patch(
  '/:id/profiles/:profileId',
  validateRequest(updatePlatformProfileSchema),
  async (req, res) => {
    const profile = await updateTenantProfile(
      parseTenantId(req.params.id),
      parseProfileId(req.params.profileId),
      req.body as UpdatePlatformProfileInput,
    );
    res.json({ data: profile });
  },
);
