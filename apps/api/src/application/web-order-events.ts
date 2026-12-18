/**
 * "A customer placed a web order" events, in process. The SSE endpoint (GET /api/events) subscribes here and
 * the public order route publishes. One API instance is deployed (docs/deploy-coolify.md); with several, this
 * would move to Postgres LISTEN/NOTIFY or Redis without touching the publisher or the route.
 */
export interface WebOrderNotification {
  id: number;
  ticketNumber: number;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  totalAmount: number;
  itemsCount: number;
  createdAt: string;
}

export interface WebOrderCreatedEvent {
  tenantId: number;
  order: WebOrderNotification;
}

type Listener = (event: WebOrderCreatedEvent) => void;

const listeners = new Set<Listener>();

/** Subscribes to new web orders; returns the function that unsubscribes. */
export function onWebOrderCreated(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Publishes a new web order. A failing listener is logged and never breaks the request that created it. */
export function notifyWebOrderCreated(event: WebOrderCreatedEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (err) {
      console.error('Web-order listener failed:', err);
    }
  }
}
