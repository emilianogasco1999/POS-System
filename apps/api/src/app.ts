import cors from 'cors';
import express, { type Express } from 'express';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { swaggerSpec } from './config/swagger.js';
import { errorHandler } from './presentation/middlewares/error-handler.js';
import { apiIpLimiter, apiLimiter, platformApiLimiter, sessionLimiter, webhookLimiter } from './presentation/middlewares/rate-limiter.js';
import { requirePlatformAdmin } from './presentation/middlewares/platform-session.js';
import { requireOperator, requireSession } from './presentation/middlewares/session.js';
import { cashRegistersRouter } from './presentation/routes/cash-registers.routes.js';
import { cashShiftsRouter } from './presentation/routes/cash-shifts.routes.js';
import { categoriesRouter } from './presentation/routes/categories.routes.js';
import { productsRouter } from './presentation/routes/products.routes.js';
import { reportsRouter } from './presentation/routes/reports.routes.js';
import { rolesRouter } from './presentation/routes/roles.routes.js';
import { kdsRouter } from './presentation/routes/kds.routes.js';
import { tablesRouter } from './presentation/routes/tables.routes.js';
import { requirePlan } from './presentation/middlewares/plan.js';
import { healthRouter } from './presentation/routes/health.routes.js';
import { paymentsRouter } from './presentation/routes/payments.routes.js';
import { webhooksRouter } from './presentation/routes/webhooks.routes.js';
import { paymentSettingsRouter } from './presentation/routes/payments-settings.routes.js';
import { ordersRouter } from './presentation/routes/orders.routes.js';
import { profilesRouter } from './presentation/routes/profiles.routes.js';
import { publicRouter } from './presentation/routes/public.routes.js';
import { platformAuthRouter } from './presentation/routes/platform-auth.routes.js';
import { platformTenantsRouter } from './presentation/routes/platform-tenants.routes.js';
import { tenantsRouter } from './presentation/routes/tenants.routes.js';
import { eventsRouter } from './presentation/routes/events.routes.js';
import { webOrdersRouter } from './presentation/routes/web-orders.routes.js';

export interface CreateAppOptions {
  corsOrigin?: string;
  trustProxy?: number;
}

function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const trustProxy = options.trustProxy ?? env.TRUST_PROXY;
  const corsOrigin = options.corsOrigin ?? env.CORS_ORIGIN;

  if (trustProxy > 0) {
    app.set('trust proxy', trustProxy);
  }

  app.use(
    cors({
      origin: parseCorsOrigins(corsOrigin),
      credentials: true,
    }),
  );

  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.use(express.json());
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.use(healthRouter);

  // Public: business login and logout.
  app.use('/api/tenants', apiLimiter, tenantsRouter);

  // Public: customer-facing menu, no session.
  app.use('/api/public', apiLimiter, publicRouter);

  // Public: Mercado Pago notifications (the tenant comes from the query, authenticity from x-signature).
  app.use('/api/webhooks', webhookLimiter, webhooksRouter);

  // Platform (Tano staff): its own cookie and middleware, never a business session.
  app.use('/api/platform/auth', platformApiLimiter, platformAuthRouter);
  app.use('/api/platform/tenants', platformApiLimiter, requirePlatformAdmin, platformTenantsRouter);

  // Everything else needs a business session; the tenant always comes from it.
  app.use('/api', apiIpLimiter, requireSession, sessionLimiter);
  app.use('/api/profiles', profilesRouter);

  // Operating the POS also needs an operator logged in with PIN.
  app.use('/api/roles', requireOperator, rolesRouter);
  app.use('/api/cash-registers', requireOperator, cashRegistersRouter);
  app.use('/api/categories', requireOperator, categoriesRouter);
  app.use('/api/products', requireOperator, productsRouter);
  app.use('/api/cash-shifts', requireOperator, cashShiftsRouter);
  app.use('/api/orders', requireOperator, ordersRouter);
  app.use('/api/reports', requireOperator, reportsRouter);
  app.use('/api/web-orders', requireOperator, webOrdersRouter);
  app.use('/api/events', requireOperator, eventsRouter);
  app.use('/api/payments', requireOperator, paymentsRouter);
  app.use('/api/payment-settings', requireOperator, paymentSettingsRouter);

  // Premium features.
  app.use('/api/tables', requireOperator, requirePlan('premium'), tablesRouter);
  app.use('/api/kds', requireOperator, requirePlan('premium'), kdsRouter);

  app.use(errorHandler);

  return app;
}
