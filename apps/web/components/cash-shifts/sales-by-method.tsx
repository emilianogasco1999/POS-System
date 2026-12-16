import { PAYMENT_METHOD, type PaymentMethod } from '@tano/shared';
import { formatARS } from '@/core/store/pos.store';

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
  mp_qr: 'QR Mercado Pago',
};

/** Paid sales of a shift for every payment method (zero when there were none). */
export function SalesByMethodGrid({
  salesByMethod,
  hideCash = false,
}: {
  salesByMethod: Record<string, number>;
  /** Blind count: the cash figure would let the cashier work out the expected cash. */
  hideCash?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {PAYMENT_METHOD.filter((method) => !(hideCash && method === 'cash')).map((method) => (
        <div key={method} className="rounded-xl border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">{METHOD_LABELS[method]}</p>
          <p className="text-sm font-medium tabular-nums">{formatARS(salesByMethod[method] ?? 0)}</p>
        </div>
      ))}
    </div>
  );
}
