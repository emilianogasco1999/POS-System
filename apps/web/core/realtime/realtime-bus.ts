'use client';

import { useEffect, useRef } from 'react';

/** Server hints (see apps/api realtime-events) plus the stream's own lifecycle messages. */
export type RealtimeType =
  | 'web-order'
  | 'items-ready'
  | 'caja-items-ready'
  | 'caja-orders-changed'
  | 'kds-changed'
  | 'tables-changed'
  | 'payment-confirmed'
  | 'order-voided'
  | 'shift-closed'
  | 'stream-open'
  | 'stream-closed';

/** Event names the API sends; the lifecycle messages are produced locally. */
export const SERVER_EVENT_TYPES: readonly RealtimeType[] = [
  'web-order',
  'items-ready',
  'caja-items-ready',
  'caja-orders-changed',
  'kds-changed',
  'tables-changed',
  'payment-confirmed',
  'order-voided',
  'shift-closed',
];

export interface RealtimeMessage {
  type: RealtimeType;
  data: Record<string, unknown>;
}

const listeners = new Set<(message: RealtimeMessage) => void>();

export function emitRealtime(message: RealtimeMessage): void {
  for (const listener of listeners) {
    try {
      listener(message);
    } catch (err) {
      console.error('Realtime listener failed:', err);
    }
  }
}

/**
 * Runs `onMessage` for the given message types while the component is mounted. Pages use it to refetch
 * through their usual loader the moment the server says something changed; their polling stays as backstop.
 */
export function useRealtimeRefresh(types: readonly RealtimeType[], onMessage: (message: RealtimeMessage) => void): void {
  const callback = useRef(onMessage);
  useEffect(() => {
    callback.current = onMessage;
  });
  const key = types.join(',');
  useEffect(() => {
    const wanted = new Set(key.split(',') as RealtimeType[]);
    const listener = (message: RealtimeMessage) => {
      if (wanted.has(message.type)) callback.current(message);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [key]);
}
