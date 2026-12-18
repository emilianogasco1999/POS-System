'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TableMap, TableMapEntry } from '@tano/shared';
import { Lock, Plus, Sparkles, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { OrderFigures, TableTile } from '@/components/tables/table-tile';
import { TableOrderPanel } from '@/components/tables/table-order-panel';
import { fetchTableMap, openAccount } from '@/components/tables/tables-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { errorText } from '@/core/api/payments';
import { cn } from '@/lib/utils';
import { hasPermission, usePosStore } from '@/core/store/pos.store';
import { useWaiterAlertsStore } from '@/core/store/waiter-alerts.store';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';

const POLL_MS = 10_000;

function PremiumLock() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 p-6 pt-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-semibold">Mesas es una función Premium</h2>
      <p className="text-sm text-muted-foreground">
        Gestioná mesas, cuentas abiertas y comandas por estación pasándote al plan Premium.
      </p>
      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-accent px-4 py-3 text-sm font-medium text-primary-ink">
        <Sparkles className="h-4 w-4" />
        Escribinos para pasar a Premium
      </div>
    </div>
  );
}

/** Count of items ready to take to the table; renders nothing at zero. */
function ReadyBadge({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      aria-label={`${count} ${count === 1 ? 'ítem listo' : 'ítems listos'} para llevar`}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-primary px-1.5 text-xs font-medium tabular-nums text-primary-foreground',
        className,
      )}
    >
      {count}
    </span>
  );
}

function TablesMap() {
  const profile = usePosStore((s) => s.profile);
  const canOpen = hasPermission(profile, 'tables.open');
  const canSee =
    canOpen ||
    hasPermission(profile, 'tables.charge') ||
    hasPermission(profile, 'tables.move') ||
    hasPermission(profile, 'tables.split');

  const [map, setMap] = useState<TableMap | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [orderId, setOrderId] = useState<number | null>(null);
  // A free table selected but not yet occupied: it only opens its order with the first product.
  const [newTable, setNewTable] = useState<{ id: number; name: string } | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [busy, setBusy] = useState(false);

  // Ready items this waiter loaded, counted per table and per salon area.
  const readyAlerts = useWaiterAlertsStore((s) => s.alerts);
  const readyByTable = new Map<number, number>();
  const readyByArea = new Map<string, number>();
  let readyOnAccounts = 0;
  for (const a of readyAlerts) {
    if (a.tableId === null) {
      readyOnAccounts += 1;
      continue;
    }
    readyByTable.set(a.tableId, (readyByTable.get(a.tableId) ?? 0) + 1);
    const area = a.area ?? 'Sin zona';
    readyByArea.set(area, (readyByArea.get(area) ?? 0) + 1);
  }

  // "Ver mesa" in the popup asks this page to open that order; closing the panel clears the request.
  const requestedOrderId = useWaiterAlertsStore((s) => s.openOrderId);

  const load = useCallback(async () => {
    try {
      setMap(await fetchTableMap());
      setNow(Date.now());
    } catch {
      // Transient errors keep the last map; the next tick retries.
    }
  }, []);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  // Another terminal opened, moved, split or charged a table (or the kitchen delivered an item).
  useRealtimeRefresh(['tables-changed', 'stream-open'], () => {
    if (canSee) void loadRef.current();
  });

  useEffect(() => {
    if (!canSee) return;
    void loadRef.current();
    const timer = setInterval(() => void loadRef.current(), POLL_MS);
    return () => clearInterval(timer);
  }, [canSee]);

  const selectTable = async (table: TableMapEntry) => {
    if (table.order) {
      setOrderId(table.order.id);
      return;
    }
    if (!canOpen) {
      toast.error('No tenés permiso para abrir mesas');
      return;
    }
    setNewTable({ id: table.id, name: table.name });
  };

  /** Another waiter occupied the free table first: show their order instead. */
  const showTakenTable = async (tableId: number) => {
    const fresh = await fetchTableMap();
    setMap(fresh);
    setNow(Date.now());
    const taken = fresh.tables.find((t) => t.id === tableId)?.order;
    setNewTable(null);
    if (taken) setOrderId(taken.id);
  };

  const createAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = accountName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const order = await openAccount(name);
      setAccountOpen(false);
      setAccountName('');
      setOrderId(order.id);
      await load();
    } catch (err) {
      toast.error(errorText(err, 'No se pudo abrir la cuenta'));
    } finally {
      setBusy(false);
    }
  };

  const shownOrderId = orderId ?? requestedOrderId;

  if (!canSee) {
    return <p className="p-6 text-sm text-muted-foreground">No tenés permiso para operar mesas.</p>;
  }

  const areas = map ? [...new Set(map.tables.map((t) => t.area ?? 'Sin zona'))] : [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-hidden>
        <span>Borde punteado: libre</span>
        <span>Borde sólido con total: ocupada</span>
      </div>

      {map && map.tables.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Todavía no hay mesas. Creá las mesas en Configuración &gt; Mesas.
        </p>
      )}

      {areas.map((area) => (
        <section key={area} className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            {area}
            <ReadyBadge count={readyByArea.get(area) ?? 0} />
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {map?.tables
              .filter((t) => (t.area ?? 'Sin zona') === area)
              .map((t) => (
                <div key={t.id} className={cn('relative', busy && 'pointer-events-none opacity-70')}>
                  <ReadyBadge count={readyByTable.get(t.id) ?? 0} className="absolute -right-1.5 -top-1.5 z-10" />
                  <TableTile table={t} now={now} onSelect={(table) => void selectTable(table)} />
                </div>
              ))}
          </div>
        </section>
      ))}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">
            Cuentas abiertas ({map?.accounts.length ?? 0})
            <ReadyBadge count={readyOnAccounts} className="ml-2" />
          </h2>
          {canOpen && (
            <Button size="sm" onClick={() => setAccountOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Nueva cuenta
            </Button>
          )}
        </div>
        {map && map.accounts.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay cuentas abiertas sin mesa.</p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {map?.accounts.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setOrderId(a.id)}
              aria-label={`Cuenta ${a.accountName}, abierta`}
              className="flex min-h-28 w-full flex-col justify-between gap-2 rounded-xl border border-solid border-primary bg-primary/10 p-3 text-left hover:bg-primary/15"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-base font-semibold">{a.accountName}</p>
                <UserRound className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-primary-ink">Cuenta abierta</p>
                <OrderFigures order={a} now={now} />
              </div>
            </button>
          ))}
        </div>
      </section>

      <TableOrderPanel
        key={shownOrderId ?? (newTable ? `new-${newTable.id}` : 'none')}
        orderId={shownOrderId}
        newTable={newTable}
        onTableTaken={(tableId) => void showTakenTable(tableId)}
        onClose={() => {
          setOrderId(null);
          setNewTable(null);
          useWaiterAlertsStore.getState().consumeOpenOrder();
        }}
        onChanged={() => void load()}
      />

      <ResponsiveDialog
        open={accountOpen}
        onOpenChange={(o) => !o && setAccountOpen(false)}
        title="Nueva cuenta"
        description="Una cuenta abierta sin mesa, identificada por un nombre."
        className="sm:max-w-sm"
      >
        <form onSubmit={createAccount} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="account-name">Nombre</Label>
            <Input
              id="account-name"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              maxLength={60}
              placeholder="Ej: Barra - Juan"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAccountOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || accountName.trim() === ''}>
              Abrir cuenta
            </Button>
          </div>
        </form>
      </ResponsiveDialog>
    </div>
  );
}

export default function TablesPage() {
  const tenant = usePosStore((state) => state.tenant);
  const isPremium = tenant?.plan === 'premium';

  return <PosShell title="Mesas">{isPremium ? <TablesMap /> : <PremiumLock />}</PosShell>;
}
