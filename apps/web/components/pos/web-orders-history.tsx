'use client';

import { useCallback, useEffect, useState } from 'react';
import { WEB_ORDER_HISTORY_STATUS, type WebOrderHistoryStatus } from '@tano/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/core/api/api.client';
import { WEB_STATUS_LABEL, WebOrderRow, type WebOrder } from '@/components/pos/web-order-row';
import { FULFILLMENT_OPTIONS, Segmented, type FulfillmentFilter } from '@/components/pos/web-orders-filters';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';

const PAGE_SIZE = 20;

type StatusFilter = 'all' | WebOrderHistoryStatus;
const STATUS_OPTIONS: ReadonlyArray<readonly [StatusFilter, string]> = [
  ['all', 'Todos'],
  ...WEB_ORDER_HISTORY_STATUS.map((s) => [s, WEB_STATUS_LABEL[s]] as const),
];

interface HistoryResponse {
  data: WebOrder[];
  meta: { total: number; page: number; pageSize: number };
}

/** Every web order of the bar, in any state, with filters and pages. */
export function WebOrdersHistory() {
  const [fulfillment, setFulfillment] = useState<FulfillmentFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<WebOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<HistoryResponse>('/api/web-orders/history', {
        params: {
          page,
          pageSize: PAGE_SIZE,
          ...(fulfillment !== 'all' ? { fulfillment } : {}),
          ...(status !== 'all' ? { status } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      });
      setOrders(res.data.data);
      setTotal(res.data.meta.total);
    } catch {
      toast.error('No se pudo cargar el historial');
    } finally {
      setLoading(false);
    }
  }, [fulfillment, status, from, to, page]);

  useEffect(() => {
    // Fetch on mount and whenever a filter changes; state is set around the awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useRealtimeRefresh(['caja-items-ready', 'caja-orders-changed', 'kds-changed'], () => {
    void load();
  });

  /** A new filter always starts from the first page. */
  const withFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Tipo de pedido" value={fulfillment} options={FULFILLMENT_OPTIONS} onChange={withFirstPage(setFulfillment)} />
        <Segmented label="Estado" value={status} options={STATUS_OPTIONS} onChange={withFirstPage(setStatus)} />
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="history-from">
            Desde
          </label>
          <Input
            id="history-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => withFirstPage(setFrom)(e.target.value)}
            className="h-9 w-40"
          />
          <label className="text-xs text-muted-foreground" htmlFor="history-to">
            Hasta
          </label>
          <Input
            id="history-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => withFirstPage(setTo)(e.target.value)}
            className="h-9 w-40"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        La jornada va de 06:00 a 06:00. {total} {total === 1 ? 'pedido' : 'pedidos'}.
      </p>

      {!loading && orders.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">No hay pedidos con estos filtros.</p>
      )}
      <ul className="space-y-2">
        {orders.map((order) => (
          <WebOrderRow key={order.id} order={order} showDate showPaymentMethod onPrepChanged={() => void load()} />
        ))}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-xs text-muted-foreground">
            Página {page} de {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
