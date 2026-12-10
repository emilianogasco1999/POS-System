import { Router, type Router as ExpressRouter } from 'express';

export const tablesRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/tables:
 *   get:
 *     tags:
 *       - Tables
 *     summary: Lists the business tables (Premium). Table management arrives in MVP4.
 *     responses:
 *       200:
 *         description: Table list
 *       403:
 *         description: The business is on the standard plan (code PLAN_REQUIRED)
 */
tablesRouter.get('/', (_req, res) => {
  res.json({ data: [] });
});
