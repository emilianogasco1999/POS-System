'use client';

import { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/core/api/base-url';
import { emitRealtime, SERVER_EVENT_TYPES, useRealtimeRefresh } from '@/core/realtime/realtime-bus';

/** How long the stream stays open after the last page unmounts, so navigating does not reconnect it. */
const CLOSE_GRACE_MS = 1500;

let source: EventSource | null = null;
let users = 0;
let connected = false;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

function setConnected(next: boolean): void {
  if (connected === next) return;
  connected = next;
  emitRealtime({ type: next ? 'stream-open' : 'stream-closed', data: {} });
}

function open(): void {
  const es = new EventSource(`${API_BASE_URL}/api/events`, { withCredentials: true });
  es.onopen = () => setConnected(true);
  es.onerror = () => setConnected(false);
  for (const type of SERVER_EVENT_TYPES) {
    es.addEventListener(type, (event) => {
      try {
        emitRealtime({ type, data: JSON.parse((event as MessageEvent<string>).data) as Record<string, unknown> });
      } catch {
        // A malformed event is ignored; the polling backstop still catches up.
      }
    });
  }
  source = es;
}

function acquire(): void {
  users += 1;
  clearTimeout(closeTimer);
  // A stream the server ended for good (e.g. 401 after logout) is replaced by a fresh one.
  if (source && source.readyState === EventSource.CLOSED) source = null;
  if (!source) open();
}

function release(): void {
  users -= 1;
  if (users > 0) return;
  closeTimer = setTimeout(() => {
    source?.close();
    source = null;
    setConnected(false);
  }, CLOSE_GRACE_MS);
}

/**
 * Keeps one Server-Sent Events connection to the API while at least one mounted shell asks for it (every page
 * mounts its own shell, so the connection is shared and survives navigation). The browser reconnects by itself;
 * events are not replayed, so listeners refetch on `stream-open` and deduplicate by id. The session cookie
 * travels with `withCredentials`. If the stream cannot be opened, the regular polling keeps working alone.
 */
export function useRealtimeStream(enabled: boolean): boolean {
  const [isConnected, setIsConnected] = useState(connected);
  useRealtimeRefresh(['stream-open'], () => setIsConnected(true));
  useRealtimeRefresh(['stream-closed'], () => setIsConnected(false));
  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    acquire();
    return release;
  }, [enabled]);
  return enabled && isConnected;
}
