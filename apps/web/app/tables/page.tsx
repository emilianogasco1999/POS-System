'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TableMap, TableMapEntry } from '@tano/shared';
import { Lock, Plus, Sparkles, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { OrderFigures, TableTile } from '@/components/tables/table-tile';
import { TableOrderPanel } from '@/components/tables/table-order-panel';
import { fetchTableMap, openAccount, openTable } from '@/components/tables/tables-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { errorText } from '@/core/api/payments';
import { hasPermission, usePosStore } from '@/core/store/pos.store';

const POLL_MS = 10_000;

function PremiumLock() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 p-6 pt-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-bold tracking-tight">Mesas es una función Premium</h2>
      <p className="text-sm text-muted-foreground">
        Gestioná mesas, cuentas abiertas y comandas por estación pasándote al plan Premium.
      </p>
      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-accent px-4 py-3 text-sm font-semibold text-primary">
        <Sparkles className="h-4 w-4" />
        Escribinos para pasar a Premium
      </div>
    </div>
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
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    try {
      const order = await openTable(table.id);
      setOrderId(order.id);
      await load();
    } catch (err) {
      toast.error(errorText(err, 'No se pudo abrir la mesa'));
      await load();
    } finally {
      setBusy(false);
    }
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
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{area}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {map?.tables
              .filter((t) => (t.area ?? 'Sin zona') === area)
              .map((t) => (
                <div key={t.id} className={busy ? 'pointer-events-none opacity-70' : undefined}>
                  <TableTile table={t} now={now} onSelect={(table) => void selectTable(table)} />
                </div>
              ))}
          </div>
        </section>
      ))}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Cuentas abiertas ({map?.accounts.length ?? 0})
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
              className="flex min-h-28 flex-col justify-between gap-2 rounded-2xl border-2 border-solid border-primary bg-primary/10 p-3 text-left hover:bg-primary/15"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-base font-bold">{a.accountName}</p>
                <UserRound className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Cuenta abierta</p>
                <OrderFigures order={a} now={now} />
              </div>
            </button>
          ))}
        </div>
      </section>

      <TableOrderPanel key={orderId ?? 'none'} orderId={orderId} onClose={() => setOrderId(null)} onChanged={() => void load()} />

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
