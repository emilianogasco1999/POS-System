'use client';

import { useEffect, useRef } from 'react';
import { API_BASE_URL } from '@/core/api/base-url';
import { toWebOrderSummary, type WebOrderSummary } from '@/core/realtime/web-order-summary';

interface Handlers {
  onWebOrder: (order: WebOrderSummary) => void;
  /** Fired on every (re)connection: the moment to refetch whatever may have been missed while offline. */
  onOpen: () => void;
  onConnectionChange: (connected: boolean) => void;
}

/**
 * Subscribes to the API's Server-Sent Events stream while `enabled`. The browser reconnects by itself after a
 * drop; events are not replayed, so callers refetch in `onOpen` and deduplicate by order id.
 * The session cookie travels with `withCredentials`. If the stream cannot be opened (e.g. 401), the callers'
 * regular polling keeps working on its own.
 */
export function useRealtimeEvents(enabled: boolean, handlers: Handlers): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    const source = new EventSource(`${API_BASE_URL}/api/events`, { withCredentials: true });
    source.onopen = () => {
      ref.current.onConnectionChange(true);
      ref.current.onOpen();
    };
    source.onerror = () => ref.current.onConnectionChange(false);
    source.addEventListener('web-order', (event) => {
      try {
        ref.current.onWebOrder(toWebOrderSummary(JSON.parse((event as MessageEvent<string>).data)));
      } catch {
        // A malformed event is ignored; the polling backstop still reports the order.
      }
    });
    return () => {
      source.close();
      ref.current.onConnectionChange(false);
    };
  }, [enabled]);
}
