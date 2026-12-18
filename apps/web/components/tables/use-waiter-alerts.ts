'use client';

import { useEffect } from 'react';
import type { WaiterAlert } from '@tano/shared';
import { useWaiterAlertsStore } from '@/core/store/waiter-alerts.store';
import { fetchWaiterAlerts } from './tables-api';

/**
 * How ready-item alerts reach the browser. Polling today; a Server-Sent Events transport can replace it
 * later (the API already emits `onItemsReady`) without touching the store, badges or popup.
 */
export interface AlertTransport {
  /** Starts delivering the full current list through `onAlerts`; returns a function that stops it. */
  start: (onAlerts: (alerts: WaiterAlert[]) => void) => () => void;
}

const POLL_MS = 10_000;

/**
 * Polls while the tab is visible and catches up the moment it becomes visible again. Revalidation
 * (If-None-Match / 304) is done by the browser's HTTP cache against the endpoint's ETag.
 */
export function createPollingTransport(intervalMs = POLL_MS, fetchAlerts = fetchWaiterAlerts): AlertTransport {
  return {
    start: (onAlerts) => {
      let stopped = false;
      const tick = async () => {
        if (document.visibilityState !== 'visible') return;
        try {
          const alerts = await fetchAlerts();
          if (!stopped) onAlerts(alerts);
        } catch {
          // Transient failures keep the last numbers; the next tick retries.
        }
      };
      void tick();
      const timer = setInterval(() => void tick(), intervalMs);
      document.addEventListener('visibilitychange', tick);
      return () => {
        stopped = true;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', tick);
      };
    },
  };
}

const transport = createPollingTransport();

/** Keeps the waiter alerts store fed while `enabled`; clears it otherwise. */
export function useWaiterAlertsPolling(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      useWaiterAlertsStore.getState().reset();
      return;
    }
    return transport.start((alerts) => useWaiterAlertsStore.getState().receive(alerts));
  }, [enabled]);
}
