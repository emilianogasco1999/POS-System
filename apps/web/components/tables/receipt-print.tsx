'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { PAPER_WIDTHS_MM } from '@tano/shared';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { usePaperWidth } from '@/core/print/paper-width';
import { ThermalReceipt } from '@/features/orders/presentation/components/thermal-receipt';
import { cn } from '@/lib/utils';
import type { ReceiptJob } from './table-receipts';

/** Paper width of the printer on this device (58 or 80 mm). */
export function PaperWidthToggle({ className }: { className?: string }) {
  const width = usePaperWidth((s) => s.paperWidthMm);
  const setWidth = usePaperWidth((s) => s.setPaperWidthMm);
  return (
    <div role="radiogroup" aria-label="Ancho del papel" className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span>Papel</span>
      <div className="inline-flex rounded-lg bg-secondary p-0.5">
        {PAPER_WIDTHS_MM.map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={width === w}
            onClick={() => setWidth(w)}
            className={cn(
              'rounded-md px-2 py-1 text-xs font-medium transition-colors',
              width === w ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground',
            )}
          >
            {w} mm
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Prints a receipt job: renders it in the print root (the only thing the print stylesheet leaves visible),
 * opens the browser print dialog and reports back when it closes.
 */
export function ReceiptPrinter({ job, onDone }: { job: ReceiptJob | null; onDone: () => void }) {
  // The latest callback, read when printing ends: depending on it would re-open the print dialog on every render.
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!job) return;
    const finish = () => onDoneRef.current();
    window.addEventListener('afterprint', finish, { once: true });
    // One frame so the receipt is in the DOM (and its @page rule applied) before the dialog opens.
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
    };
  }, [job]);

  if (!job || typeof document === 'undefined') return null;
  return createPortal(
    <div id="thermal-receipt-print-root" className="hidden print:block">
      <ThermalReceipt
        printable
        kind={job.kind}
        order={job.order}
        part={job.part}
        cashReceived={job.cashReceived}
        issuedAt={job.issuedAt}
      />
    </div>,
    document.body,
  );
}

/** Shown right after a charge: the ticket with the payment data, ready to print. */
export function ReceiptDialog({
  job,
  title,
  onPrint,
  onClose,
}: {
  job: ReceiptJob | null;
  title: string;
  onPrint: () => void;
  onClose: () => void;
}) {
  return (
    <ResponsiveDialog open={job !== null} onOpenChange={(open) => !open && onClose()} title={title} description="Podés imprimir el ticket para el cliente.">
      {job && (
        <div className="space-y-3">
          <div className="max-h-[50vh] overflow-y-auto py-1">
            <ThermalReceipt kind={job.kind} order={job.order} part={job.part} cashReceived={job.cashReceived} issuedAt={job.issuedAt} />
          </div>
          <PaperWidthToggle className="justify-center" />
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="outline" onClick={onPrint}>
              <Printer className="h-4 w-4" aria-hidden /> Imprimir ticket
            </Button>
            <Button onClick={onClose}>Listo</Button>
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
