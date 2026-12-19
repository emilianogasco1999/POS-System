'use client';

import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { describeWebOrder, type WebOrderSummary } from '@/core/realtime/web-order-summary';

/**
 * Centered notice for new web orders. Deliberately non-modal: no overlay, no focus change and no key
 * handling, so a cashier in the middle of a sale keeps typing where they were. Only the card itself
 * receives pointer events; everything around it stays clickable. It never closes by itself: it stays until
 * the cashier dismisses it or goes to the order.
 */
export function NewWebOrderAlert({ orders, onDismiss }: { orders: WebOrderSummary[]; onDismiss: () => void }) {
  const shown = orders.slice(-3).reverse();
  const hidden = orders.length - shown.length;
  // The live region stays mounted and the card renders inside it: regions that appear together with their
  // content are not announced by some screen readers.
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4 print:hidden"
    >
      {orders.length > 0 && (
      <div
        className="pointer-events-auto w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-lg"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary-ink">
            <Inbox className="size-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-sm font-semibold">
              {orders.length === 1 ? 'Tenés una solicitud nueva desde la web' : `Tenés ${orders.length} solicitudes nuevas desde la web`}
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {shown.map((o) => (
                <li key={o.id}>
                  <span className="font-mono">#{o.ticketNumber}</span> · {describeWebOrder(o)}
                </li>
              ))}
              {hidden > 0 && <li>y {hidden} más</li>}
            </ul>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onDismiss}>
            Seguir
          </Button>
          <Link href="/incoming" onClick={onDismiss}>
            <Button type="button" size="sm">
              Ver pedido
            </Button>
          </Link>
        </div>
      </div>
      )}
    </div>
  );
}
