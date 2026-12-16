'use client';

import Link from 'next/link';
import { Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Centered notice for new web orders. Deliberately non-modal: no overlay, no focus change and no key
 * handling, so a cashier in the middle of a sale keeps typing where they were. Only the card itself
 * receives pointer events; everything around it stays clickable.
 */
export function NewWebOrderAlert({ count, onDismiss }: { count: number; onDismiss: () => void }) {
  if (count === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4 print:hidden">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-lg"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary-ink">
            <Inbox className="size-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-sm font-semibold">
              {count === 1 ? 'Tenés una solicitud nueva desde la web' : `Tenés ${count} solicitudes nuevas desde la web`}
            </p>
            <p className="text-xs text-muted-foreground">Podés verla ahora o seguir con tu tarea.</p>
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
    </div>
  );
}
