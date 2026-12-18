import { Router, type Router as ExpressRouter } from 'express';
import { onWebOrderCreated } from '../../application/web-order-events.js';
import { hasOperatorPermission } from '../middlewares/permissions.js';

export const eventsRouter: ExpressRouter = Router();

/** Keeps proxies (Traefik, load balancers) from closing an idle stream. */
const HEARTBEAT_MS = 25_000;
/** How long the browser waits before reconnecting after the stream drops. */
const RETRY_MS = 5_000;

/**
 * @openapi
 * /api/events:
 *   get:
 *     tags: [Events]
 *     summary: Server-Sent Events stream with real-time notifications for the business
 *     description: >
 *       Event `web-order` (requires `web_orders.view`) is sent when a customer places a web order; its `id` is the
 *       order id and `data` the order summary. Clients must deduplicate by id and refetch on (re)connect: events
 *       are not replayed.
 *     responses:
 *       200:
 *         description: text/event-stream
 */
eventsRouter.get('/', (req, res) => {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Tells nginx-style proxies not to buffer the stream.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write(`retry: ${RETRY_MS}\n: connected\n\n`);

  const canSeeWebOrders = hasOperatorPermission(req, 'web_orders.view');
  const tenantId = req.tenantId;

  const off = onWebOrderCreated((event) => {
    if (!canSeeWebOrders || event.tenantId !== tenantId) return;
    res.write(`id: ${event.order.id}\nevent: web-order\ndata: ${JSON.stringify(event.order)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    off();
  });
});
