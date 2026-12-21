'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ban, Bell, HandPlatter, Inbox, Lock, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { selectUnreadCount, useNotificationsStore, type AppNotification } from '@/core/store/notifications.store';
import { cn } from '@/lib/utils';

const KIND_ICON = { web_order: Inbox, ready: HandPlatter, payment: QrCode, void: Ban, shift: Lock } as const;

function KindIcon({ kind }: { kind: AppNotification['kind'] }) {
  const Icon = KIND_ICON[kind];
  return <Icon className="size-4" strokeWidth={1.5} />;
}

const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Bell with an unread counter and the list of recent alerts. Click outside or Escape closes it. */
export function NotificationBell() {
  const items = useNotificationsStore((s) => s.items);
  const unread = useNotificationsStore(selectUnreadCount);
  const { markRead, markAllRead, clear } = useNotificationsStore.getState();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="icon"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notificaciones (${unread} sin leer)` : 'Notificaciones'}
        aria-expanded={open}
      >
        <Bell strokeWidth={1.5} />
      </Button>
      {unread > 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      )}
      {open && (
        <div
          role="region"
          aria-label="Notificaciones"
          className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="text-sm font-semibold">Notificaciones</p>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={markAllRead} disabled={unread === 0}>
                Marcar leídas
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={items.length === 0}>
                Limpiar
              </Button>
            </div>
          </div>
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No hay notificaciones.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {items.map((n) => (
                <li key={n.key}>
                  <Link
                    href={n.href}
                    onClick={() => {
                      markRead(n.key);
                      setOpen(false);
                    }}
                    className={cn('flex items-start gap-3 px-3 py-2.5 hover:bg-secondary/50', !n.read && 'bg-accent/40')}
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary-ink">
                      <KindIcon kind={n.kind} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{n.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {timeFormat.format(new Date(n.createdAt))}
                        </span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{n.body}</span>
                    </span>
                    {!n.read && (
                      <>
                        <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-primary" />
                        <span className="sr-only">Sin leer</span>
                      </>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
