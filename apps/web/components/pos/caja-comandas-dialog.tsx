'use client';

import { useMemo, useState } from 'react';
import { ORDER_ORIGIN_LABELS, type CajaTrackingBoard, type OrderOrigin, type TrackedOrder } from '@tano/shared';
import { Bike, CheckCheck, ChefHat, GlassWater, PackageCheck, ShoppingBag, Store } from 'lucide-react';
import { toast } from 'sonner';
import { markOrderDelivered, markOrderPickedUp, STATION_TITLES } from '@/components/kds/kds-api';
import { ComandaItemActions } from '@/components/tables/deliver-item-button';
import { PrepBadge, PrepOperatorNote } from '@/components/tables/prep-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { errorText } from '@/core/api/payments';
import { cn } from '@/lib/utils';

type TabFilter = 'active' | 'delivered';
type OriginFilter = 'all' | 'counter' | 'pickup' | 'delivery';

const ORIGIN_FILTERS: ReadonlyArray<readonly [OriginFilter, string]> = [
  ['all', 'Todos'],
  ['counter', 'Mostrador'],
  ['pickup', 'Retiro'],
  ['delivery', 'Delivery'],
];

const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function originIcon(origin: OrderOrigin) {
  if (origin === 'delivery') return Bike;
  if (origin === 'pickup' || origin === 'web') return ShoppingBag;
  return Store;
}

/** Priority score so orders with ready items bubble to the top of the active view. */
function urgencyRank(order: TrackedOrder): number {
  if (order.items.some((i) => i.prepStatus === 'ready')) return 0;
  if (order.items.some((i) => i.prepStatus === 'picked_up')) return 1;
  if (order.items.some((i) => i.prepStatus === 'pending')) return 2;
  return 3;
}

function summarizeOrderPrep(order: TrackedOrder): { label: string; className: string } {
  const ready = order.items.filter((i) => i.prepStatus === 'ready').reduce((s, i) => s + i.quantity, 0);
  const picked = order.items.filter((i) => i.prepStatus === 'picked_up').reduce((s, i) => s + i.quantity, 0);
  const pending = order.items.filter((i) => i.prepStatus === 'pending').reduce((s, i) => s + i.quantity, 0);

  if (ready > 0) {
    return {
      label: ready === 1 ? '1 listo para retirar' : `${ready} listos para retirar`,
      className: 'bg-success-bg text-success-ink',
    };
  }
  if (picked > 0 && pending === 0) {
    return { label: 'Retirado · pendiente entrega', className: 'bg-info-bg text-info-ink' };
  }
  if (pending > 0) {
    return {
      label: pending === 1 ? '1 en preparación' : `${pending} en preparación`,
      className: 'bg-warning-bg text-warning-ink',
    };
  }
  return { label: 'Entregado', className: 'bg-secondary text-muted-foreground' };
}

export function CajaComandasDialog({
  open,
  onOpenChange,
  board,
  loading,
  canAct,
  onRefresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: CajaTrackingBoard | null;
  loading: boolean;
  canAct: boolean;
  onRefresh: () => void;
}) {
  const [tab, setTab] = useState<TabFilter>('active');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const { activeOrders, deliveredOrders } = useMemo(() => {
    const all = board?.orders ?? [];
    const active: TrackedOrder[] = [];
    const delivered: TrackedOrder[] = [];
    for (const order of all) {
      if (order.items.every((i) => i.prepStatus === 'delivered')) delivered.push(order);
      else active.push(order);
    }
    active.sort((a, b) => urgencyRank(a) - urgencyRank(b));
    return { activeOrders: active, deliveredOrders: delivered };
  }, [board]);

  const visibleOrders = useMemo(() => {
    const source = tab === 'active' ? activeOrders : deliveredOrders;
    if (originFilter === 'all') return source;
    return source.filter((o) => (o.origin === 'web' ? 'pickup' : o.origin) === originFilter);
  }, [activeOrders, deliveredOrders, originFilter, tab]);

  const runBatch = async (orderId: number, action: () => Promise<void>, fallbackMsg: string) => {
    setBusyOrderId(orderId);
    try {
      await action();
    } catch (err) {
      toast.error(errorText(err, fallbackMsg));
    } finally {
      setBusyOrderId(null);
      onRefresh();
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Seguimiento de comandas"
      description="Estado en tiempo real de pedidos de Mostrador y Web pasados por Cocina y Barra."
      className="sm:max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-border bg-secondary/50 p-0.5">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                tab === 'active' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Activas ({activeOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('delivered')}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                tab === 'delivered'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Entregadas ({deliveredOrders.length})
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {ORIGIN_FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setOriginFilter(key)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  originFilter === key
                    ? 'border-primary bg-accent text-primary-ink'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
          {loading && !board ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Cargando comandas…</p>
          ) : visibleOrders.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border py-10 text-center">
              <CheckCheck className="h-7 w-7 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">
                {tab === 'active' ? 'No hay comandas pendientes de entrega' : 'Todavía no hay comandas entregadas'}
              </p>
              <p className="text-xs text-muted-foreground">
                {tab === 'active'
                  ? 'Las ventas de Caja y pedidos Web aceptados aparecerán acá con su estado de preparación.'
                  : 'Cuando marques ítems como entregados quedarán registrados acá con su responsable.'}
              </p>
            </div>
          ) : (
            visibleOrders.map((order) => {
              const OriginIcon = originIcon(order.origin);
              const summary = summarizeOrderPrep(order);
              const hasReady = order.items.some((i) => i.prepStatus === 'ready');
              const hasDeliverable = order.items.some((i) => i.prepStatus === 'ready' || i.prepStatus === 'picked_up');
              const isBusy = busyOrderId === order.id;

              return (
                <article
                  key={order.id}
                  className={cn(
                    'space-y-3 rounded-xl border bg-card p-3.5',
                    hasReady ? 'border-success/50' : 'border-border',
                  )}
                >
                  <header className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{order.label}</span>
                        <Badge variant="secondary" className="gap-1">
                          <OriginIcon className="h-3 w-3" aria-hidden />
                          {ORDER_ORIGIN_LABELS[order.origin]}
                        </Badge>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
                            summary.className,
                          )}
                        >
                          {summary.label}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Ticket <span className="font-mono">#{order.ticketNumber}</span> ·{' '}
                        {timeFormat.format(new Date(order.createdAt))}
                        {order.cashRegisterName ? ` · ${order.cashRegisterName}` : ''}
                        {order.createdBy ? ` · ${order.createdBy.name}` : ''}
                        {order.status === 'open' ? ' · Pendiente de cobro' : ''}
                      </p>
                    </div>

                    {canAct && (hasReady || hasDeliverable) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hasReady && order.items.filter((i) => i.prepStatus === 'ready').length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              void runBatch(
                                order.id,
                                async () => {
                                  await markOrderPickedUp(order.id);
                                },
                                'No se pudieron marcar los ítems como retirados',
                              )
                            }
                          >
                            <PackageCheck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                            Retirar listos
                          </Button>
                        )}
                        {hasDeliverable &&
                          order.items.filter((i) => i.prepStatus === 'ready' || i.prepStatus === 'picked_up').length >
                            1 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                void runBatch(
                                  order.id,
                                  async () => {
                                    await markOrderDelivered(order.id);
                                  },
                                  'No se pudo marcar el pedido como entregado',
                                )
                              }
                            >
                              <CheckCheck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                              Entregar todo
                            </Button>
                          )}
                      </div>
                    )}
                  </header>

                  <ul className="divide-y divide-border rounded-lg border border-border bg-secondary/20">
                    {order.items.map((item) => {
                      const StationIcon = item.station === 'kitchen' ? ChefHat : GlassWater;
                      return (
                        <li
                          key={item.id}
                          className="flex flex-col gap-2 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">
                                {item.quantity} × {item.productName}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                <StationIcon className="h-3 w-3" aria-hidden />
                                {STATION_TITLES[item.station]}
                              </span>
                            </div>
                            {item.note && <p className="text-xs italic text-muted-foreground">Nota: {item.note}</p>}
                            <PrepOperatorNote pickedUpBy={item.pickedUpBy} deliveredBy={item.deliveredBy} />
                          </div>

                          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                            <PrepBadge status={item.prepStatus} />
                            {canAct && (
                              <ComandaItemActions itemId={item.id} status={item.prepStatus} onDone={onRefresh} />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })
          )}
        </div>
      </div>
    </ResponsiveDialog>
  );
}
