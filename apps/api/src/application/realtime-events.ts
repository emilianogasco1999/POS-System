import type { Permission } from '@tano/shared';

/**
 * Small "something changed" hints pushed over GET /api/events. They carry ids, never business data: the
 * browser reacts by refetching through the regular endpoints, so what each operator may see stays decided
 * there. A hint is delivered only to operators holding at least one permission of its audience.
 */
export const HINT_TYPES = [
  'items-ready',
  'caja-items-ready',
  'caja-orders-changed',
  'kds-changed',
  'tables-changed',
  'payment-confirmed',
  'order-voided',
  'shift-closed',
] as const;

export type HintType = (typeof HINT_TYPES)[number];

export const KDS_AUDIENCE: readonly Permission[] = ['kds.bar', 'kds.kitchen'];
export const TABLES_AUDIENCE: readonly Permission[] = ['tables.open', 'tables.move', 'tables.split', 'tables.charge'];
export const WAITER_AUDIENCE: readonly Permission[] = ['tables.open'];
export const CAJA_AUDIENCE: readonly Permission[] = ['cash.open', 'cash.close', 'web_orders.view'];
export const SELLER_AUDIENCE: readonly Permission[] = ['orders.create', 'tables.charge'];
export const VOID_AUDIENCE: readonly Permission[] = ['kds.bar', 'kds.kitchen', 'orders.void'];
export const SHIFT_AUDIENCE: readonly Permission[] = ['cash.open', 'cash.close'];

export interface HintEvent {
  tenantId: number;
  type: HintType;
  audience: readonly Permission[];
  /** Operator whose action caused the hint; clients skip notifying the author about their own action. */
  actorId?: number | null;
  data?: Record<string, string | number>;
}

type Listener = (event: HintEvent) => void;

const listeners = new Set<Listener>();

/** Subscribes to hints; returns the function that unsubscribes. */
export function onHint(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Publishes a hint. A failing listener is logged and never breaks the request that caused it. */
export function publishHint(event: HintEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (err) {
      console.error('Realtime hint listener failed:', err);
    }
  }
}
