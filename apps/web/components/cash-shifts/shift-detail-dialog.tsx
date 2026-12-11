'use client';

import { useEffect, useState } from 'react';
import { PAYMENT_METHOD, type PaymentMethod } from '@tano/shared';
import { Loader2 } from 'lucide-react';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { fetchShiftDetail, type ClosedShiftDetail, type ClosedShiftRow } from '@/core/api/cash-shifts';
import { formatARS } from '@/core/store/pos.store';
import { DifferenceBadge } from './difference-badge';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
  mp_qr: 'QR Mercado Pago',
};

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? 'font-bold' : 'font-medium'}>{value}</span>
    </div>
  );
}

export function ShiftDetailDialog({
  shift,
  onClose,
}: {
  shift: ClosedShiftRow | null;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<ClosedShiftDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDetail(null);
    setFailed(false);
    if (!shift) return;
    let cancelled = false;
    fetchShiftDetail(shift.id)
      .then((d) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [shift]);

  return (
    <ResponsiveDialog
      open={Boolean(shift)}
      onOpenChange={(o) => !o && onClose()}
      title={shift ? `Turno #${shift.id} — ${shift.cashRegisterName}` : 'Turno'}
      description={shift ? `${formatDateTime(shift.openedAt)} a ${formatDateTime(shift.closedAt)}` : undefined}
      className="sm:max-w-lg"
    >
      {failed ? (
        <p className="py-6 text-center text-sm text-destructive">No se pudo cargar el detalle del turno.</p>
      ) : !detail ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Cargando" />
        </div>
      ) : (
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
          <p className="text-xs text-muted-foreground">
            Abrió {detail.openedBy.name} · Cerró {detail.closedBy?.name ?? '—'}
          </p>

          <section>
            <h3 className="mb-1 text-sm font-bold">Arqueo</h3>
            <div className="divide-y divide-border rounded-xl border border-border px-3">
              <Row label="Apertura" value={formatARS(detail.openingCash)} />
              <Row label="Ventas en efectivo" value={formatARS(detail.cashSales)} />
              <Row label="Ingresos" value={formatARS(detail.movementsIn)} />
              <Row label="Egresos" value={formatARS(detail.movementsOut)} />
              <Row label="Esperado" value={formatARS(detail.expectedCash)} strong />
              <Row label="Declarado" value={formatARS(detail.declaredCash ?? 0)} strong />
            </div>
            <div className="mt-2">
              <DifferenceBadge difference={detail.cashDifference ?? 0} />
            </div>
            {detail.notes && <p className="mt-2 text-xs text-muted-foreground">Notas: {detail.notes}</p>}
          </section>

          <section>
            <h3 className="mb-1 text-sm font-bold">
              Ventas por medio de pago ({detail.ordersCount} {detail.ordersCount === 1 ? 'venta' : 'ventas'})
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHOD.map((method) => (
                <div key={method} className="rounded-xl border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">{METHOD_LABELS[method]}</p>
                  <p className="text-sm font-bold">{formatARS(detail.salesByMethod[method] ?? 0)}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-sm font-bold">Movimientos de caja</h3>
            {detail.movements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Este turno no tuvo movimientos.</p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {detail.movements.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(m.createdAt)} · {m.createdBy.name}
                      </p>
                    </div>
                    <span className={m.type === 'out' ? 'font-bold text-destructive' : 'font-bold'}>
                      {m.type === 'out' ? '−' : '+'}
                      {formatARS(m.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </ResponsiveDialog>
  );
}
