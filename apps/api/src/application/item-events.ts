import { publishHint, WAITER_AUDIENCE } from './realtime-events.js';

/**
 * "An item became ready to carry" events. Waiters are nudged over the event stream (hint `items-ready`) and
 * refetch GET /api/tables/alerts; the polling of that endpoint stays as the backstop. Other subscribers
 * (LISTEN/NOTIFY...) can still plug in here without touching the code that marks items ready.
 */
export interface ItemsReadyEvent {
  tenantId: number;
  itemIds: number[];
}

type Listener = (event: ItemsReadyEvent) => void;

const listeners = new Set<Listener>();

/** Subscribes to ready events; returns the function that unsubscribes. */
export function onItemsReady(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Publishes a ready event. A failing listener is logged and never breaks the request that marked the items. */
export function notifyItemsReady(event: ItemsReadyEvent): void {
  if (event.itemIds.length === 0) return;
  publishHint({ tenantId: event.tenantId, type: 'items-ready', audience: WAITER_AUDIENCE, data: { count: event.itemIds.length } });
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (err) {
      console.error('Items-ready listener failed:', err);
    }
  }
}
