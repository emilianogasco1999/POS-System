'use client';

import { create } from 'zustand';
import type { WaiterAlert } from '@tano/shared';
import { fetchWaiterAlerts } from '@/components/tables/tables-api';

/**
 * Item ids already seen in this browser session. Module-level on purpose: every page mounts its own
 * PosShell, and navigating must not re-announce items. null until the first response, which only sets
 * the baseline (items that were already ready when the waiter arrived do not pop up).
 */
let knownIds: Set<number> | null = null;

interface WaiterAlertsState {
  /** Every ready item this waiter loaded (drives the badges). */
  alerts: WaiterAlert[];
  /** Items that became ready since the popup was last dismissed. */
  fresh: WaiterAlert[];
  /** Order the waiter chose to open from the popup; the tables page consumes it. */
  openOrderId: number | null;
  receive: (alerts: WaiterAlert[]) => void;
  dismiss: () => void;
  requestOpenOrder: (orderId: number) => void;
  consumeOpenOrder: () => void;
  reset: () => void;
}

export const useWaiterAlertsStore = create<WaiterAlertsState>((set, get) => ({
  alerts: [],
  fresh: [],
  openOrderId: null,
  receive: (alerts) => {
    const ids = new Set(alerts.map((a) => a.itemId));
    const arrived = knownIds === null ? [] : alerts.filter((a) => !knownIds!.has(a.itemId));
    knownIds = ids;
    // Items delivered meanwhile no longer need the waiter's attention.
    const fresh = [...get().fresh.filter((a) => ids.has(a.itemId)), ...arrived];
    set({ alerts, fresh });
  },
  dismiss: () => set({ fresh: [] }),
  requestOpenOrder: (orderId) => set({ openOrderId: orderId, fresh: [] }),
  consumeOpenOrder: () => set({ openOrderId: null }),
  reset: () => {
    knownIds = null;
    set({ alerts: [], fresh: [], openOrderId: null });
  },
}));

/** Fetches now and publishes the result; used after an action that changes what is ready (e.g. delivering). */
export async function refreshWaiterAlerts(): Promise<void> {
  try {
    useWaiterAlertsStore.getState().receive(await fetchWaiterAlerts());
  } catch {
    // Transient failures keep the last numbers; the next tick retries.
  }
}
