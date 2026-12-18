'use client';

import { create } from 'zustand';

export interface AppNotification {
  /** Identity used to deduplicate (e.g. `web-order:42`): the same event delivered twice shows once. */
  key: string;
  kind: 'web_order';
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
  /** Adds a notification unless one with the same key exists; returns whether it was new. */
  add: (notification: Omit<AppNotification, 'read'>) => boolean;
  markRead: (key: string) => void;
  markAllRead: () => void;
  remove: (key: string) => void;
  clear: () => void;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  add: (notification) => {
    if (get().items.some((n) => n.key === notification.key)) return false;
    set((state) => ({ items: [{ ...notification, read: false }, ...state.items].slice(0, MAX_ITEMS) }));
    return true;
  },
  markRead: (key) => set((state) => ({ items: state.items.map((n) => (n.key === key ? { ...n, read: true } : n)) })),
  markAllRead: () => set((state) => ({ items: state.items.map((n) => (n.read ? n : { ...n, read: true })) })),
  remove: (key) => set((state) => ({ items: state.items.filter((n) => n.key !== key) })),
  clear: () => set({ items: [] }),
}));

export const selectUnreadCount = (state: NotificationsState): number => state.items.filter((n) => !n.read).length;
