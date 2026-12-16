import { Router, type Router as ExpressRouter } from 'express';

export const healthRouter: ExpressRouter = Router();

/**
 * @openapi
 * /healthz:
 *   get:
 *     tags:
 *       - System
 *     summary: Health check probe
 *     responses:
 *       200:
 *         description: Service is healthy
 */
healthRouter.get(['/healthz', '/api/healthz'], (_req, res) => {
  res.json({ status: 'ok', service: '@tano/api' });
});
