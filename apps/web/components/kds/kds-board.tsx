'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ORDER_ORIGIN_LABELS, type KdsBoard as KdsBoardData, type KdsTicket, type ProductStation } from '@tano/shared';
import { AlertTriangle, CheckCheck, Clock, HandPlatter, Lock, PackageCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorText } from '@/core/api/payments';
import { hasPermission, usePosStore } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';
import { fetchKdsBoard, markItemReady, markOrderReady, STATION_TITLES } from './kds-api';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';

const POLL_MS = 5_000;
const CLOCK_MS = 30_000;
const AMBER_MIN = 10;
const RED_MIN = 20;

type Urgency = 'normal' | 'late' | 'critical';

function urgencyOf(minutes: number): Urgency {
  if (minutes >= RED_MIN) return 'critical';
  if (minutes >= AMBER_MIN) return 'late';
  return 'normal';
}

const URGENCY_STYLES: Record<Urgency, { card: string; chip: string; text: string }> = {
  normal: { card: 'border-border', chip: 'bg-secondary text-foreground', text: '' },
  late: {
    card: 'border-warning',
    chip: 'bg-warning-bg text-warning-ink',
    text: 'Demorada',
  },
  critical: {
    card: 'border-destructive',
    chip: 'bg-destructive-bg text-destructive-ink',
    text: 'Muy demorada',
  },
};

function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

function TicketCard({
  ticket,
  now,
  canReady,
  busy,
  onItemReady,
  onAllReady,
}: {
  ticket: KdsTicket;
  now: number;
  canReady: boolean;
  busy: boolean;
  onItemReady: (itemId: number) => void;
  onAllReady: (orderId: number) => void;
}) {
  const minutes = minutesSince(ticket.oldestSentAt, now);
  const urgency = urgencyOf(minutes);
  const style = URGENCY_STYLES[urgency];

  return (
    <article
      aria-label={`Comanda ${ticket.label}, ${minutes} minutos de espera`}
      className={cn('flex flex-col gap-3 rounded-xl border bg-card p-4', style.card)}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="truncate text-xl font-semibold">{ticket.label}</h2>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center rounded bg-secondary px-1.5 py-0.5 font-medium text-foreground">
              {ORDER_ORIGIN_LABELS[ticket.origin]}
            </span>
            <span>· Ticket #{ticket.ticketNumber}</span>
            {ticket.channel === 'web' && <span>· Pedido web</span>}
          </div>
        </div>
        <div className={cn('flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-medium tabular-nums', style.chip)}>
          {urgency === 'normal' ? (
            <Clock className="h-4 w-4" aria-hidden />
          ) : (
            <AlertTriangle className="h-4 w-4" aria-hidden />
          )}
          <span>{minutes} min</span>
          {style.text && <span className="ml-1 text-xs">{style.text}</span>}
        </div>
      </header>

      <ul className="space-y-2">
        {ticket.items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-2 rounded-xl bg-secondary/60 p-2.5">
            <div className="min-w-0">
              <p className="text-base font-semibold">
                <span className="mr-1.5 text-primary-ink">{item.quantity}×</span>
                {item.productName}
              </p>
              {item.note && (
                <p className="mt-1 inline-block rounded-md bg-warning-bg px-2 py-0.5 text-sm font-medium text-warning-ink">
                  Nota: {item.note}
                </p>
              )}
            </div>
            {canReady && (
              <Button type="button" size="sm" disabled={busy} onClick={() => onItemReady(item.id)}>
                Listo
              </Button>
            )}
          </li>
        ))}
      </ul>

      {canReady && ticket.items.length > 1 && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => onAllReady(ticket.orderId)}>
          <CheckCheck className="mr-1.5 h-4 w-4" aria-hidden />
          Todo listo
        </Button>
      )}
    </article>
  );
}

/** Full-screen-friendly comanda grid of one station. Polls every 5 s; wait times tick every 30 s. */
export function KdsBoard({ station }: { station: ProductStation }) {
  const profile = usePosStore((s) => s.profile);
  const permission = station === 'bar' ? 'kds.bar' : 'kds.kitchen';
  const canSee = hasPermission(profile, permission);
  const canReady = hasPermission(profile, 'kds.ready');

  const [board, setBoard] = useState<KdsBoardData | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      setBoard(await fetchKdsBoard(station));
      setNow(Date.now());
      setOffline(false);
    } catch {
      // Keep the last board visible and say so; the next tick retries.
      setOffline(true);
    }
  }, [station]);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  // New items sent, items marked ready or a sale voided: refresh now instead of at the next poll.
  useRealtimeRefresh(['kds-changed', 'order-voided', 'stream-open'], () => {
    if (canSee) void loadRef.current();
  });

  useEffect(() => {
    if (!canSee) return;
    void loadRef.current();
    const poll = setInterval(() => void loadRef.current(), POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [canSee, station]);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(errorText(err, failure));
    } finally {
      await load();
      setBusy(false);
    }
  };

  if (!canSee) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-8 pt-16 text-center">
        <Lock className="h-8 w-8 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">
          No tenés permiso para ver las comandas de {STATION_TITLES[station].toLowerCase()}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Comandas de {STATION_TITLES[station].toLowerCase()}
          {board && <span className="ml-2 text-sm font-medium text-muted-foreground">({board.tickets.length})</span>}
        </h2>
        <p className="text-xs text-muted-foreground" role="status">
          {offline ? 'Sin conexión: mostrando la última actualización' : 'Se actualiza cada 5 segundos'}
        </p>
      </div>

      {board && board.tickets.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-12 text-center">
          <CheckCheck className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="text-base font-semibold">No hay comandas pendientes</p>
          <p className="text-sm text-muted-foreground">Cuando entre un pedido para {STATION_TITLES[station].toLowerCase()} aparece acá.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {board?.tickets.map((ticket) => (
          <TicketCard
            key={ticket.orderId}
            ticket={ticket}
            now={now}
            canReady={canReady}
            busy={busy}
            onItemReady={(id) => void run(() => markItemReady(id), 'No se pudo marcar el ítem como listo')}
            onAllReady={(id) => void run(() => markOrderReady(id, station), 'No se pudo marcar la comanda como lista')}
          />
        ))}
      </div>

      {board && board.recentlyReady.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Listos y retirados recientemente</h3>
          <ul className="flex flex-wrap gap-2">
            {board.recentlyReady.map((r) => {
              const isPicked = r.prepStatus === 'picked_up';
              return (
                <li
                  key={r.id}
                  className={cn(
                    'inline-flex flex-wrap items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium',
                    isPicked ? 'bg-info-bg text-info-ink' : 'bg-success-bg text-success-ink',
                  )}
                >
                  {isPicked ? (
                    <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  ) : (
                    <HandPlatter className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  )}
                  <span>
                    {r.quantity}× {r.productName} · {r.label} ({ORDER_ORIGIN_LABELS[r.origin]} · #{r.ticketNumber})
                  </span>
                  <span className="opacity-85">
                    · {isPicked ? `Retirado${r.pickedUpByName ? ` por ${r.pickedUpByName}` : ''}` : 'Listo para retirar'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
