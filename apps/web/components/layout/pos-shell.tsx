'use client';

import { useCallback, useEffect, useState } from 'react';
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
import { ShiftEndReminder } from '@/components/layout/shift-end-reminder';
import { ThemeToggle } from '@/components/theme-toggle';
import { apiClient } from '@/core/api/api.client';
import { hasPermission, usePosStore, type ActiveProfile, type ActiveTenant } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

/**
 * Pending web order ids already seen in this browser session. Module-level on purpose: every page
 * mounts its own PosShell, and navigating must not re-announce orders or lose ones that arrived meanwhile.
 * null until the first poll, which only sets the baseline (orders already waiting do not alert).
 */
let knownPendingIds: Set<number> | null = null;

const NAV_ITEMS: Array<{ href: string; label: string; icon: typeof Store; premium?: boolean; permission?: Permission }> = [
  { href: '/pos', label: 'Caja', icon: Store, permission: 'orders.create' },
  { href: '/incoming', label: 'Pedidos web', icon: Inbox, permission: 'web_orders.view' },
  { href: '/cash-registers', label: 'Cajas', icon: Armchair },
  { href: '/cash-shifts', label: 'Turnos', icon: ClipboardList, permission: 'cash.view_expected' },
  { href: '/products', label: 'Productos', icon: CupSoda, permission: 'catalog.edit' },
  { href: '/reports', label: 'Reportes', icon: BarChart3, permission: 'reports.daily' },
  { href: '/roles', label: 'Equipo y Roles', icon: ShieldCheck, permission: 'settings.roles' },
  { href: '/settings', label: 'Configuración', icon: Settings, permission: 'settings.business' },
  { href: '/tables', label: 'Mesas', icon: LayoutGrid, premium: true, permission: 'tables.open' },
  { href: '/kds/bar', label: 'Barra', icon: GlassWater, premium: true, permission: 'kds.bar' },
  { href: '/kds/kitchen', label: 'Cocina', icon: ChefHat, premium: true, permission: 'kds.kitchen' },
];

export function PosShell({
  title,
  rightSlot,
  fixedHeight = false,
  children,
}: {
  title: string;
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
  const [pendingWebOrders, setPendingWebOrders] = useState(0);
  const [newWebOrders, setNewWebOrders] = useState(0);

  const refreshPendingCount = useCallback(async () => {
    try {
      const res = await apiClient.get<{ data: Array<{ id: number }> }>('/api/web-orders', {
        params: { status: 'pending' },
      });
      const ids = new Set(res.data.data.map((o) => o.id));
      setPendingWebOrders(ids.size);
      if (knownPendingIds !== null) {
        const fresh = [...ids].filter((id) => !knownPendingIds!.has(id)).length;
        if (fresh > 0) setNewWebOrders((n) => n + fresh);
      }
      knownPendingIds = ids;
    } catch {
      // Ignore (e.g. 403 or transient failures): the badge keeps its last value.
    }
  }, []);

  // Same 10 s cadence as the incoming-orders page; only for operators who can see them.
  useEffect(() => {
    if (!canViewWebOrders) {
      setPendingWebOrders(0);
      setNewWebOrders(0);
      knownPendingIds = null;
      return;
    }
    void refreshPendingCount();
    // A background tab does not need fresh numbers; skipping it keeps idle tabs off the API.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshPendingCount();
    }, 10_000);
    return () => clearInterval(timer);
  }, [canViewWebOrders, refreshPendingCount]);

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
    knownPendingIds = null;
    logout();
    router.push('/login');
  };

  return (
    <div
      className={cn(
        'flex flex-col bg-background text-foreground',
        fixedHeight ? 'h-screen overflow-hidden' : 'min-h-screen',
      )}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:px-6 print:hidden">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setDrawerOpen(true)}
            aria-label="Abrir menú"
            className="h-10 w-10 rounded-xl"
          >
            <PanelLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-bold tracking-tight lg:text-lg">{title}</h1>
            {shift && (
              <Badge
                variant="secondary"
                className="hidden border border-emerald-200 bg-emerald-50 text-emerald-700 sm:inline-flex"
              >
                ● {shift.cashRegisterName} · Turno #{shift.id}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {rightSlot}
        </div>
      </header>

      <ShiftEndReminder />

      <NewWebOrderAlert count={newWebOrders} onDismiss={() => setNewWebOrders(0)} />

      {/* Main Content */}
      <main className={cn('flex-1', fixedHeight && 'min-h-0 overflow-hidden')}>{children}</main>

      {/* Sidebar Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex print:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col justify-between bg-card p-6 shadow-2xl">
            <div className="flex flex-col gap-6">
              {/* Brand */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
                    T
                  </div>
                  <span className="text-xl font-bold tracking-tight">Tano</span>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setDrawerOpen(false)}
                  className="h-8 w-8 rounded-lg"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {/* Active Profile */}
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">Cajero activo</p>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
                    {(profile?.name ?? 'NP').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{profile?.name ?? 'Sin sesión'}</p>
                    <p className="text-xs capitalize text-muted-foreground">
                      Rol: {profile?.role ?? '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Nav Links */}
              <nav className="flex flex-col gap-1.5">
                {NAV_ITEMS.filter((item) => !item.permission || hasPermission(profile, item.permission)).map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={cn(
                        'flex h-12 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors',
                        active
                          ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                      {item.href === '/incoming' && pendingWebOrders > 0 && (
                        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
                          {pendingWebOrders}
                        </span>
                      )}
                      {item.premium && !isPremium && (
                        <span className="ml-auto flex items-center gap-1 text-[10px] font-semibold uppercase">
                          <Lock className="h-3 w-3" />
                          Premium
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-red-50 hover:text-destructive"
            >
              <LogOut className="h-4 w-4 text-primary" />
              Cerrar sesión
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
