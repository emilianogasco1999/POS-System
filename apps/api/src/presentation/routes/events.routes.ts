import { Router, type Response, type Router as ExpressRouter } from 'express';
import { onHint } from '../../application/realtime-events.js';
import { onWebOrderCreated } from '../../application/web-order-events.js';
import { hasOperatorPermission } from '../middlewares/permissions.js';

export const eventsRouter: ExpressRouter = Router();

/** Open streams per business session, so logging out can end them (a stream is authorized only when it opens). */
const streamsBySession = new Map<number, Set<Response>>();

/** Ends every open event stream of a session; called when the operator logs out. */
export function closeEventStreams(sessionId: number): void {
  for (const res of streamsBySession.get(sessionId) ?? []) res.end();
}

/** Keeps proxies (Traefik, load balancers) from closing an idle stream. */
const HEARTBEAT_MS = 25_000;
/** Streams one session may keep open (a few tabs); beyond that the oldest ends, so a runaway client cannot pile them up. */
const MAX_STREAMS_PER_SESSION = 5;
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
 *       order id and `data` the order summary. Hint events (`items-ready`, `kds-changed`, `tables-changed`,
 *       `payment-confirmed`, `order-voided`, `shift-closed`) only say that something changed and carry ids: each
 *       goes to operators holding one of its audience permissions and the client refetches. Clients must
 *       deduplicate by id and refetch on (re)connect: events are not replayed.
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
  const offHint = onHint((event) => {
    if (event.tenantId !== tenantId || !hasOperatorPermission(req, ...event.audience)) return;
    res.write(`event: ${event.type}\ndata: ${JSON.stringify({ actorId: event.actorId ?? null, ...event.data })}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  const sessionStreams = streamsBySession.get(req.sessionId) ?? new Set<Response>();
  // Sets iterate in insertion order: the first ones are the oldest.
  for (const oldest of [...sessionStreams].slice(0, Math.max(0, sessionStreams.size + 1 - MAX_STREAMS_PER_SESSION))) {
    oldest.end();
  }
  sessionStreams.add(res);
  streamsBySession.set(req.sessionId, sessionStreams);

  req.on('close', () => {
    clearInterval(heartbeat);
    off();
    offHint();
    sessionStreams.delete(res);
    if (sessionStreams.size === 0) streamsBySession.delete(req.sessionId);
  });
});
