'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Armchair,
  ClipboardList,
  BarChart3,
  ChefHat,
  CupSoda,
  GlassWater,
  Inbox,
  LayoutGrid,
  Lock,
  LogOut,
  PanelLeft,
  Settings,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import type { Permission } from '@tano/shared';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { NewWebOrderAlert } from '@/components/layout/new-web-order-alert';
import { NotificationBell } from '@/components/layout/notification-bell';
import { WaiterReadyAlert } from '@/components/layout/waiter-ready-alert';
import { useWaiterAlertsPolling } from '@/components/tables/use-waiter-alerts';
import { refreshWaiterAlerts, useWaiterAlertsStore } from '@/core/store/waiter-alerts.store';
import { ShiftEndReminder } from '@/components/layout/shift-end-reminder';
import { ThemeToggle } from '@/components/theme-toggle';
import { apiClient } from '@/core/api/api.client';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';
import { useRealtimeStream } from '@/core/realtime/use-realtime-stream';
import { canReceiveNotifications as canReceiveNotificationsFor } from '@/core/access/notifications';
import { describeWebOrder, toWebOrderSummary, type WebOrderSummary } from '@/core/realtime/web-order-summary';
import { useNotificationsStore } from '@/core/store/notifications.store';
import { canAccessCaja, homeRouteFor } from '@/core/access/caja';
import { hasPermission, usePosStore, type ActiveProfile, type ActiveTenant } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

/**
 * Web order ids already seen in this browser session, from the stream or from polling. Module-level on purpose:
 * every page mounts its own PosShell, and navigating must not re-announce orders. Ids are never pruned, so an
 * order announced by the stream is not announced again by a poll that started before it existed.
 */
const knownWebOrderIds = new Set<number>();
/** False until the first poll, which only sets the baseline (orders already waiting do not alert). */
let webOrdersBaselined = false;

/** Polling is only a backstop while the stream is up, and the original cadence while it is down. */
const POLL_INTERVAL_STREAM_UP_MS = 60_000;
const POLL_INTERVAL_STREAM_DOWN_MS = 10_000;
/** Bumped on every reset and every poll: a response that is no longer the latest must not touch state. */
let pollGeneration = 0;

function resetWebOrderTracking(): void {
  knownWebOrderIds.clear();
  webOrdersBaselined = false;
  pollGeneration += 1;
}

const NAV_GROUPS = ['Operación', 'Catálogo', 'Gestión', 'Salón'] as const;
type NavGroup = (typeof NAV_GROUPS)[number];

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: typeof Store;
  group: NavGroup;
  premium?: boolean;
  permission?: Permission;
  /** Custom rule instead of a single permission. A page behind it is also blocked when opened by URL. */
  access?: (profile: ActiveProfile | null) => boolean;
}> = [
  { href: '/pos', label: 'Caja', icon: Store, group: 'Operación', access: canAccessCaja },
  { href: '/incoming', label: 'Pedidos web', icon: Inbox, group: 'Operación', permission: 'web_orders.view' },
  { href: '/cash-shifts', label: 'Turnos', icon: ClipboardList, group: 'Operación', permission: 'cash.view_expected' },
  { href: '/cash-registers', label: 'Cajas', icon: Armchair, group: 'Operación', access: canAccessCaja },
  { href: '/products', label: 'Productos', icon: CupSoda, group: 'Catálogo', permission: 'catalog.edit' },
  { href: '/reports', label: 'Reportes', icon: BarChart3, group: 'Gestión', permission: 'reports.daily' },
  { href: '/roles', label: 'Equipo y roles', icon: ShieldCheck, group: 'Gestión', permission: 'settings.roles' },
  { href: '/settings', label: 'Configuración', icon: Settings, group: 'Gestión', permission: 'settings.business' },
  { href: '/tables', label: 'Mesas', icon: LayoutGrid, group: 'Salón', premium: true, permission: 'tables.open' },
  { href: '/kds/bar', label: 'Barra', icon: GlassWater, group: 'Salón', premium: true, permission: 'kds.bar' },
  { href: '/kds/kitchen', label: 'Cocina', icon: ChefHat, group: 'Salón', premium: true, permission: 'kds.kitchen' },
];

/** Brand, grouped navigation and the active operator. Rendered in the fixed sidebar and inside the drawer. */
function ShellNav({
  profile,
  pathname,
  pendingWebOrders,
  readyItems,
  isPremium,
  onNavigate,
  onLogout,
  onClose,
}: {
  profile: ActiveProfile | null;
  pathname: string;
  pendingWebOrders: number;
  readyItems: number;
  isPremium: boolean;
  onNavigate?: () => void;
  onLogout: () => void;
  onClose?: () => void;
}) {
  const visible = NAV_ITEMS.filter((item) =>
    item.access ? item.access(profile) : !item.permission || hasPermission(profile, item.permission),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
            T
          </div>
          <span className="text-base font-semibold tracking-tight">Tano</span>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Cerrar menú">
            <X />
          </Button>
        )}
      </div>

      <nav aria-label="Principal" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => {
          const items = visible.filter((item) => item.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="mt-6 first:mt-2">
              <p className="mb-2 px-2.5 text-xs text-faint">{group}</p>
              <ul className="flex flex-col gap-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                          active
                            ? 'bg-muted font-medium text-foreground'
                            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                        )}
                      >
                        <Icon className={cn('size-4 shrink-0', active && 'text-primary-ink')} strokeWidth={1.5} />
                        <span className="truncate">{item.label}</span>
                        {item.href === '/incoming' && pendingWebOrders > 0 && (
                          <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-md bg-accent px-1.5 text-xs font-medium tabular-nums text-primary-ink">
                            {pendingWebOrders}
                          </span>
                        )}
                        {item.href === '/tables' && readyItems > 0 && (
                          <span
                            aria-label={`${readyItems} ${readyItems === 1 ? 'ítem listo' : 'ítems listos'} para llevar`}
                            className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-md bg-accent px-1.5 text-xs font-medium tabular-nums text-primary-ink"
                          >
                            {readyItems}
                          </span>
                        )}
                        {item.premium && !isPremium && (
                          <span className="ml-auto flex items-center gap-1 text-xs text-faint">
                            <Lock className="size-3.5" strokeWidth={1.5} />
                            Premium
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-3 border-t border-border p-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">
          {(profile?.name ?? 'NP').slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{profile?.name ?? 'Sin sesión'}</p>
          <p className="truncate text-xs capitalize text-muted-foreground">{profile?.role ?? '—'}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión">
          <LogOut strokeWidth={1.5} />
        </Button>
      </div>
    </div>
  );
}

function AccessDenied({ label, homeHref }: { label: string; homeHref: string }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 p-6 pt-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        <Lock className="size-6" strokeWidth={1.5} />
      </div>
      <h2 className="text-xl font-semibold">No tenés acceso a {label}</h2>
      <p className="text-sm text-muted-foreground">Tu rol no incluye este permiso. Pedile acceso a un administrador.</p>
      <Link href={homeHref}>
        <Button type="button">Ir a mi pantalla</Button>
      </Link>
    </div>
  );
}

export function PosShell({
  title,
  shortTitle,
  rightSlot,
  fixedHeight = false,
  children,
}: {
  title: string;
  /** Shown instead of `title` below the `sm` breakpoint, when the top bar actions leave little room. */
  shortTitle?: string;
  rightSlot?: React.ReactNode;
  /** Locks the shell to the viewport height; the page owns its inner scroll areas. */
  fixedHeight?: boolean;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { tenant, profile, shift, logout, refreshTenant, refreshProfile } = usePosStore();
  const isPremium = tenant?.plan === 'premium';
  const canViewWebOrders = hasPermission(profile, 'web_orders.view');
  const canReceiveNotifications = canReceiveNotificationsFor(profile);
  const profileId = profile?.id ?? null;
  const hasNotificationAccess = canReceiveNotifications;
  useEffect(() => {
    // Notifications belong to one profile and to the permissions it holds right now.
    useNotificationsStore.getState().bindOwner(hasNotificationAccess ? profileId : null);
  }, [profileId, hasNotificationAccess]);
  const [pendingWebOrders, setPendingWebOrders] = useState(0);
  const newWebOrders = useNotificationsStore((s) => s.alertOrders);
  const readyItems = useWaiterAlertsStore((s) => s.alerts.length);
  useWaiterAlertsPolling(isPremium && hasPermission(profile, 'tables.open'));

  /** Shows the persistent alert and adds a bell entry, once per order however it arrived (stream or poll). */
  const announceWebOrder = useCallback((order: WebOrderSummary) => {
    if (knownWebOrderIds.has(order.id)) return;
    knownWebOrderIds.add(order.id);
    useNotificationsStore.getState().pushAlert(order);
    useNotificationsStore.getState().add({
      key: `web-order:${order.id}`,
      kind: 'web_order',
      title: `Pedido web #${order.ticketNumber}`,
      body: describeWebOrder(order),
      href: '/incoming',
      createdAt: new Date().toISOString(),
    });
  }, []);

  const refreshPendingCount = useCallback(async () => {
    const generation = ++pollGeneration;
    try {
      const res = await apiClient.get<{ data: Parameters<typeof toWebOrderSummary>[0][] }>('/api/web-orders', {
        params: { status: 'pending' },
      });
      // A newer poll started, or the session was reset (logout): this response is stale.
      if (generation !== pollGeneration) return;
      setPendingWebOrders(res.data.data.length);
      const wasBaselined = webOrdersBaselined;
      webOrdersBaselined = true;
      for (const raw of res.data.data) {
        const order = toWebOrderSummary(raw);
        if (wasBaselined) announceWebOrder(order);
        else knownWebOrderIds.add(order.id);
      }
    } catch {
      // Ignore (e.g. 403 or transient failures): the badge keeps its last value.
    }
  }, [announceWebOrder]);

  // Real time through the shared event stream; reconnecting refetches whatever was missed while offline.
  const streamConnected = useRealtimeStream(profile !== null);
  const isWaiter = isPremium && hasPermission(profile, 'tables.open');
  useRealtimeRefresh(['web-order'], (message) => {
    if (!canViewWebOrders) return;
    announceWebOrder(toWebOrderSummary(message.data as unknown as Parameters<typeof toWebOrderSummary>[0]));
    void refreshPendingCount();
  });
  useRealtimeRefresh(['stream-open'], () => {
    if (canViewWebOrders) void refreshPendingCount();
    if (isWaiter) void refreshWaiterAlerts();
  });
  // Kitchen/bar marked something ready: the waiter's alerts refresh now instead of at the next poll.
  useRealtimeRefresh(['items-ready'], () => {
    if (isWaiter) void refreshWaiterAlerts();
  });
  // Kitchen/bar marked items of a counter or web order ready: notify Caja / Web operators in the bell.
  useRealtimeRefresh(['caja-items-ready'], (message) => {
    if (!isPremium || (!canAccessCaja(profile) && !canViewWebOrders)) return;
    const orderId = Number(message.data.orderId);
    const count = Number(message.data.count ?? 1);
    const channel = String(message.data.channel ?? 'pos');
    const label = String(message.data.label ?? `Pedido #${message.data.ticketNumber ?? orderId}`);
    const itemsKey = String(message.data.itemsKey ?? orderId);
    useNotificationsStore.getState().add({
      key: `caja-ready:${orderId}:${itemsKey}`,
      kind: 'ready',
      title: `Comanda lista · ${label}`,
      body: `${count === 1 ? '1 ítem listo' : `${count} ítems listos`} para retirar o entregar.`,
      href: channel === 'web' && canViewWebOrders ? '/incoming' : '/pos',
      createdAt: new Date().toISOString(),
    });
  });
  useRealtimeRefresh(['payment-confirmed'], (message) => {
    const ticket = message.data.ticketNumber;
    useNotificationsStore.getState().add({
      key: `payment:${message.data.orderId}`,
      kind: 'payment',
      title: `Pago QR confirmado${ticket ? ` · venta #${ticket}` : ''}`,
      body: 'Mercado Pago aprobó el pago.',
      href: isWaiter ? '/tables' : '/pos',
      createdAt: new Date().toISOString(),
    });
  });
  useRealtimeRefresh(['order-voided'], (message) => {
    // The operator who voided it already knows; only people able to void are told.
    if (message.data.actorId === profile?.id || !hasPermission(profile, 'orders.void')) return;
    useNotificationsStore.getState().add({
      key: `void:${message.data.orderId}`,
      kind: 'void',
      title: `Venta #${message.data.ticketNumber} anulada`,
      body: 'Otro operador anuló una venta.',
      href: '/cash-shifts',
      createdAt: new Date().toISOString(),
    });
  });
  useRealtimeRefresh(['shift-closed'], (message) => {
    const store = usePosStore.getState();
    if (message.data.actorId === profile?.id || store.shift?.id !== message.data.shiftId) return;
    // Someone closed the shift this terminal was working on: stop selling into it.
    store.setShift(null);
    useNotificationsStore.getState().add({
      key: `shift:${message.data.shiftId}`,
      kind: 'shift',
      title: `Turno #${message.data.shiftNumber ?? message.data.shiftId} cerrado`,
      body: 'Lo cerraron desde otro dispositivo. Abrí un turno para seguir vendiendo.',
      href: '/cash-registers',
      createdAt: new Date().toISOString(),
    });
  });

  const refreshPendingRef = useRef(refreshPendingCount);
  useEffect(() => {
    refreshPendingRef.current = refreshPendingCount;
  });

  // Polling is the backstop: every 10 s while the stream is down (as before), once a minute while it is up.
  useEffect(() => {
    if (!canViewWebOrders) {
      resetWebOrderTracking();
      return;
    }
    void refreshPendingRef.current();
    // A background tab does not need fresh numbers; skipping it keeps idle tabs off the API.
    const timer = setInterval(
      () => {
        if (document.visibilityState === 'visible') void refreshPendingRef.current();
      },
      streamConnected ? POLL_INTERVAL_STREAM_UP_MS : POLL_INTERVAL_STREAM_DOWN_MS,
    );
    return () => clearInterval(timer);
  }, [canViewWebOrders, streamConnected]);

  // The plan and operator permissions can change at any time: read fresh on every page load.
  useEffect(() => {
    let ignore = false;
    const requestedTenantId = usePosStore.getState().tenant?.id ?? null;
    const requestedProfileId = usePosStore.getState().profile?.id ?? null;
    apiClient
      .get<{ data: ActiveTenant }>('/api/tenants/me')
      .then((res) => {
        // Drop a late response when the business changed or was disconnected meanwhile.
        const currentId = usePosStore.getState().tenant?.id ?? null;
        if (ignore || currentId === null || currentId !== requestedTenantId) return;
        if (res.data.data.id !== currentId) return;
        refreshTenant(res.data.data);
      })
      .catch(() => undefined);

    if (requestedProfileId !== null) {
      apiClient
        .get<{ data: ActiveProfile }>('/api/profiles/me')
        .then((res) => {
          const currentProfileId = usePosStore.getState().profile?.id ?? null;
          if (ignore || currentProfileId === null || currentProfileId !== requestedProfileId) return;
          if (res.data.data.id !== currentProfileId) return;
          refreshProfile(res.data.data);
        })
        .catch(() => undefined);
    }

    // A shift remembered by this device may have been closed elsewhere (or the data reset): drop it if so.
    const rememberedShiftId = usePosStore.getState().shift?.id ?? null;
    if (rememberedShiftId !== null) {
      apiClient
        .get<{ data: Array<{ id: number }> }>('/api/cash-shifts/open')
        .then((res) => {
          if (ignore || usePosStore.getState().shift?.id !== rememberedShiftId) return;
          if (!res.data.data.some((s) => s.id === rememberedShiftId)) usePosStore.getState().setShift(null);
        })
        .catch(() => undefined);
    }

    return () => {
      ignore = true;
    };
  }, [refreshProfile, refreshTenant]);

  const handleLogout = async () => {
    await apiClient.post('/api/profiles/logout').catch(() => undefined);
    resetWebOrderTracking();
    useNotificationsStore.getState().clear();
    useWaiterAlertsStore.getState().reset();
    logout();
    router.push('/login');
  };

  // Pages behind a custom access rule (Caja) are blocked here too, not only hidden from the menu.
  const guarded = NAV_ITEMS.find((item) => item.access && item.href === pathname);
  const blocked = guarded?.access && profile !== null && !guarded.access(profile);

  const nav = (extra: { onNavigate?: () => void; onClose?: () => void }) => (
    <ShellNav
      profile={profile}
      pathname={pathname}
      pendingWebOrders={canViewWebOrders ? pendingWebOrders : 0}
      readyItems={readyItems}
      isPremium={isPremium}
      onLogout={handleLogout}
      {...extra}
    />
  );

  return (
    <div className={cn('flex bg-background text-foreground', fixedHeight ? 'h-screen overflow-hidden' : 'min-h-screen')}>
      {/* Fixed sidebar (desktop) */}
      <aside className="hidden w-62 shrink-0 border-r border-border bg-card lg:block print:hidden">
        <div className="sticky top-0 h-screen">{nav({})}</div>
      </aside>

      <div className={cn('flex min-w-0 flex-1 flex-col', fixedHeight && 'min-h-0')}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 lg:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menú"
              className="lg:hidden"
            >
              <PanelLeft strokeWidth={1.5} />
            </Button>
            <h1 className="truncate text-base font-semibold tracking-tight">
              {shortTitle ? (
                <>
                  <span className="sm:hidden">{shortTitle}</span>
                  <span className="hidden sm:inline">{title}</span>
                </>
              ) : (
                title
              )}
            </h1>
            {shift && (
              <Badge variant="success" className="hidden sm:inline-flex">
                <span className="size-1.5 rounded-full bg-success" aria-hidden />
                <span>
                  {shift.cashRegisterName} · Turno <span className="font-mono">#{shift.shiftNumber}</span>
                </span>
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canReceiveNotifications && <NotificationBell />}
            <ThemeToggle />
            {rightSlot}
          </div>
        </header>

        <ShiftEndReminder />

        <NewWebOrderAlert orders={newWebOrders} onDismiss={() => useNotificationsStore.getState().dismissAlert()} />
        <WaiterReadyAlert />

        <main className={cn('flex-1', fixedHeight && 'min-h-0 overflow-hidden')}>
          {blocked ? <AccessDenied label={guarded.label} homeHref={homeRouteFor(profile)} /> : children}
        </main>
      </div>

      {/* Drawer (mobile and tablet) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden print:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-border bg-card shadow-lg">
            {nav({ onNavigate: () => setDrawerOpen(false), onClose: () => setDrawerOpen(false) })}
          </aside>
        </div>
      )}
    </div>
  );
}
