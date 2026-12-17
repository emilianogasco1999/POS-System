/**
 * Seam for "an item became ready to carry" events. Nothing is pushed anywhere yet: the web polls
 * GET /api/tables/alerts. When a push channel (Server-Sent Events, LISTEN/NOTIFY...) is added it
 * subscribes here, and the code that marks items ready does not change.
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
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (err) {
      console.error('Items-ready listener failed:', err);
    }
  }
}
