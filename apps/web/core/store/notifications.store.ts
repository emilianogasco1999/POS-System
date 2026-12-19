'use client';

import { create } from 'zustand';
import type { WebOrderSummary } from '@/core/realtime/web-order-summary';

export interface AppNotification {
  /** Identity used to deduplicate (e.g. `web-order:42`): the same event delivered twice shows once. */
  key: string;
  kind: 'web_order' | 'ready' | 'payment' | 'void' | 'shift';
  title: string;
  body: string;
  href: string;
  createdAt: string;
  read: boolean;
}

/** The bell keeps the most recent ones only; older alerts are not worth scrolling through. */
const MAX_ITEMS = 50;

interface NotificationsState {
  items: AppNotification[];
  /** Web orders shown in the persistent alert until dismissed. Lives here (not in a page) so it survives navigation. */
  alertOrders: WebOrderSummary[];
  /** Profile the notifications belong to: switching profile must not leak the previous one's alerts. */
  ownerId: number | null;
  bindOwner: (profileId: number | null) => void;
  pushAlert: (order: WebOrderSummary) => void;
  dismissAlert: () => void;
  /** Adds a notification unless one with the same key exists; returns whether it was new. */
  add: (notification: Omit<AppNotification, 'read'>) => boolean;
  markRead: (key: string) => void;
  markAllRead: () => void;
  clear: () => void;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  alertOrders: [],
  ownerId: null,
  bindOwner: (profileId) =>
    set((state) =>
      state.ownerId === profileId ? state : { ownerId: profileId, items: [], alertOrders: [] },
    ),
  pushAlert: (order) =>
    set((state) =>
      state.alertOrders.some((o) => o.id === order.id) ? state : { alertOrders: [...state.alertOrders, order] },
    ),
  dismissAlert: () => set({ alertOrders: [] }),
  add: (notification) => {
    if (get().items.some((n) => n.key === notification.key)) return false;
    set((state) => ({ items: [{ ...notification, read: false }, ...state.items].slice(0, MAX_ITEMS) }));
    return true;
  },
  markRead: (key) => set((state) => ({ items: state.items.map((n) => (n.key === key ? { ...n, read: true } : n)) })),
  markAllRead: () => set((state) => ({ items: state.items.map((n) => (n.read ? n : { ...n, read: true })) })),
  clear: () => set({ items: [], alertOrders: [], ownerId: null }),
}));

export const selectUnreadCount = (state: NotificationsState): number => state.items.filter((n) => !n.read).length;
