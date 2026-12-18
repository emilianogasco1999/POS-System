'use client';

import { useCallback, useEffect, useState } from 'react';
import { ORDER_ORIGINS, ORDER_ORIGIN_LABELS, PAYMENT_METHOD, type OrderOrigin, type PaymentMethod } from '@tano/shared';
import { BarChart3, Lock, Receipt, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';
import { formatARS, hasPermission, usePosStore } from '@/core/store/pos.store';

interface DailyReportData {
  date: string;
  totalSales: number;
  ordersCount: number;
  averageTicket: number;
  byPaymentMethod: Record<PaymentMethod, number>;
  byOrigin: Record<OrderOrigin, { ordersCount: number; total: number }>;
  topProducts: Array<{
    productId: number;
    productName: string;
    quantity: number;
    revenue: number;
  }>;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
  mp_qr: 'QR Mercado Pago',
};

const BUSINESS_TZ = 'America/Argentina/Buenos_Aires';
const CUTOFF_HOUR = 6;

/** Business day (YYYY-MM-DD) of the bar right now: the day runs from 06:00 to 06:00, Argentina time. */
function currentBusinessDay(): string {
  const shifted = new Date(Date.now() - CUTOFF_HOUR * 3_600_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(shifted);
}

/** "11/12/2026" from "2026-12-11". */
function formatBusinessDay(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export default function ReportsPage() {
  const { profile } = usePosStore();
  const canViewDaily = hasPermission(profile, 'reports.daily');

  const [date, setDate] = useState(currentBusinessDay);
  const [report, setReport] = useState<DailyReportData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(
    async (selectedDate: string) => {
      if (!canViewDaily) return;
      setLoading(true);
      try {
        const res = await apiClient.get<{ data: DailyReportData }>(
          `/api/reports/daily?date=${encodeURIComponent(selectedDate)}`,
        );
        setReport(res.data.data);
      } catch {
        toast.error('No se pudo cargar el reporte del día');
      } finally {
        setLoading(false);
      }
    },
    [canViewDaily],
  );

  useEffect(() => {
    void loadReport(date);
  }, [date, loadReport]);

  return (
    <PosShell
      title="Reporte del día"
      shortTitle="Reporte"
      rightSlot={
        canViewDaily ? (
          <div className="flex items-center gap-2">
            <Label htmlFor="report-date" className="hidden text-xs sm:inline">
              Fecha
            </Label>
            <Input
              id="report-date"
              name="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 w-40 text-xs"
            />
          </div>
        ) : undefined
      }
    >
      <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-6">
        {canViewDaily && (
          <p className="text-sm font-medium text-muted-foreground">
            Jornada del {formatBusinessDay(date)} (06:00 a 06:00)
          </p>
        )}
        {!canViewDaily ? (
          <div className="rounded-xl border border-border bg-card p-6 text-center">
            <Lock className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">Sin permiso para ver reportes</p>
            <p className="text-xs text-muted-foreground">
              Tu rol actual no tiene acceso al reporte del día.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Total vendido</span>
                  <TrendingUp className="h-4 w-4" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums">
                  {loading && !report ? '—' : formatARS(report?.totalSales ?? 0)}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Cantidad de ventas</span>
                  <Receipt className="h-4 w-4" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums">
                  {loading && !report ? '—' : (report?.ordersCount ?? 0)}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Ticket promedio</span>
                  <BarChart3 className="h-4 w-4" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums">
                  {loading && !report ? '—' : formatARS(report?.averageTicket ?? 0)}
                </p>
              </div>
            </div>

            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-3 text-base font-semibold">Ventas por medio de pago</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {PAYMENT_METHOD.filter(
                  // Mercado Pago QR only shows for businesses that used it, not as a missing feature.
                  (method) => method !== 'mp_qr' || (report?.byPaymentMethod.mp_qr ?? 0) > 0,
                ).map((method) => (
                  <div
                    key={method}
                    className="rounded-xl border border-border bg-background p-3.5"
                  >
                    <p className="text-xs text-muted-foreground">{METHOD_LABELS[method]}</p>
                    <p className="mt-1 text-base font-semibold tabular-nums">
                      {formatARS(report?.byPaymentMethod[method] ?? 0)}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-3 text-base font-semibold">Ventas por origen</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {ORDER_ORIGINS.filter(
                  // Web without pickup/delivery only exists for old orders: show it just when it sold.
                  (origin) => origin !== 'web' || (report?.byOrigin.web.total ?? 0) > 0,
                ).map((origin) => (
                  <div key={origin} className="rounded-xl border border-border bg-background p-3.5">
                    <p className="text-xs text-muted-foreground">{ORDER_ORIGIN_LABELS[origin]}</p>
                    <p className="mt-1 text-base font-semibold tabular-nums">
                      {formatARS(report?.byOrigin[origin].total ?? 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {report?.byOrigin[origin].ordersCount ?? 0}{' '}
                      {(report?.byOrigin[origin].ordersCount ?? 0) === 1 ? 'venta' : 'ventas'}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card p-5">
              <h2 id="top-products-heading" className="mb-3 text-base font-semibold">
                Top 10 productos más vendidos
              </h2>
              {!report || report.topProducts.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No hay ventas pagadas para esta fecha.
                </p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="top-products-heading"
                  className="overflow-x-auto rounded-xl border border-border"
                >
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/50 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">#</th>
                        <th className="px-4 py-2.5">Producto</th>
                        <th className="px-4 py-2.5 text-right">Unidades</th>
                        <th className="px-4 py-2.5 text-right">Facturado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.topProducts.map((item, idx) => (
                        <tr key={item.productId}>
                          <td className="px-4 py-2.5 text-muted-foreground">{idx + 1}</td>
                          <th className="px-4 py-2.5 font-medium">{item.productName}</th>
                          <td className="px-4 py-2.5 text-right">{item.quantity}</td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                            {formatARS(item.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </PosShell>
  );
}
