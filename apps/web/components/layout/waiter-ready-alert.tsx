'use client';

import { useRouter } from 'next/navigation';
import { HandPlatter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useWaiterAlertsStore } from '@/core/store/waiter-alerts.store';

/**
 * Non-modal notice for items that just became ready. Same rules as the web-order notice: no overlay,
 * no focus change, only the card receives pointer events. Silent (no sound) in this first version.
 */
export function WaiterReadyAlert() {
  const router = useRouter();
  const fresh = useWaiterAlertsStore((s) => s.fresh);
  const dismiss = useWaiterAlertsStore((s) => s.dismiss);
  const requestOpenOrder = useWaiterAlertsStore((s) => s.requestOpenOrder);
  if (fresh.length === 0) return null;

  const places = [...new Set(fresh.map((a) => a.tableName ?? a.accountName ?? 'Cuenta'))];
  const count = fresh.length;
  const title =
    places.length === 1
      ? `${places[0]}: ${count === 1 ? '1 ítem listo' : `${count} ítems listos`} para llevar`
      : `${count} ítems listos para llevar`;
  const detail =
    places.length === 1 ? fresh.map((a) => `${a.quantity} × ${a.productName}`).join(', ') : places.join(', ');
  const firstOrderId = fresh[0].orderId;

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4 print:hidden">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-lg"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary-ink">
            <HandPlatter className="size-5" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{detail}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={dismiss}>
            Seguir
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              // One place: land on its order. Several: just show the map, where each one is marked.
              if (places.length === 1) requestOpenOrder(firstOrderId);
              else dismiss();
              router.push('/tables');
            }}
          >
            {places.length === 1 ? 'Ver mesa' : 'Ver mesas'}
          </Button>
        </div>
      </div>
    </div>
  );
}
