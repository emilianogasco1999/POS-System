'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaymentMethod } from '@tano/shared';
import { toast } from 'sonner';
import { MpQrDialog } from '@/components/pos/mp-qr-dialog';
import { PosShell } from '@/components/layout/pos-shell';
import { EditWebOrderDialog, type OrderItemAddition, type OrderItemEdit } from '@/components/pos/edit-web-order-dialog';
import {
  EditOrderButton,
  WebOrderRow,
  WhatsAppButton,
  type IncomingOrder,
} from '@/components/pos/web-order-row';
import { FULFILLMENT_OPTIONS, Segmented, type FulfillmentFilter } from '@/components/pos/web-orders-filters';
import { WebOrdersHistory } from '@/components/pos/web-orders-history';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
import { fetchMpEnabled, type MpPayment } from '@/core/api/payments';
import { formatARS, hasPermission, usePosStore } from '@/core/store/pos.store';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';

const POLL_INTERVAL_MS = 10_000;

/** mp_qr is not a manual method: it opens the Mercado Pago QR dialog instead. */
const MANUAL_METHODS = (Object.keys({
  cash: 0,
  transfer: 0,
  card: 0,
  qr: 0,
}) as PaymentMethod[]);

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
  mp_qr: 'QR Mercado Pago',
};

interface OpenShiftRegister {
  id: number;
  name: string;
}

function errorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

function isConflict(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409;
}

export default function IncomingOrdersPage() {
  const profile = usePosStore((s) => s.profile);
  const canView = hasPermission(profile, 'web_orders.view');
  const canDecide = hasPermission(profile, 'web_orders.decide');
  const canCharge = hasPermission(profile, 'orders.create');

  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<FulfillmentFilter>('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'pending' | 'open'>('all');
  const [orders, setOrders] = useState<IncomingOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [registers, setRegisters] = useState<OpenShiftRegister[]>([]);
  const [acceptTarget, setAcceptTarget] = useState<IncomingOrder | null>(null);
  const [registerId, setRegisterId] = useState<number | null>(null);

  const [rejectTarget, setRejectTarget] = useState<IncomingOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [chargeTarget, setChargeTarget] = useState<IncomingOrder | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');

  const [editTarget, setEditTarget] = useState<IncomingOrder | null>(null);
  const [mpEnabled, setMpEnabled] = useState(false);
  const [mpTarget, setMpTarget] = useState<{ order: IncomingOrder; payment: MpPayment | null } | null>(
    null,
  );

  useEffect(() => {
    let ignore = false;
    void fetchMpEnabled().then((enabled) => {
      if (!ignore) setMpEnabled(enabled);
    });
    return () => {
      ignore = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get<{ data: IncomingOrder[] }>('/api/web-orders');
      setOrders(res.data.data);
    } catch {
      // Transient errors keep the last list; the next tick retries.
    } finally {
      setLoaded(true);
    }
  }, []);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  // A new web order arrives or a comanda changes prep state: the list updates immediately, not at the next poll.
  useRealtimeRefresh(
    ['web-order', 'caja-items-ready', 'caja-orders-changed', 'kds-changed', 'stream-open'],
    () => {
      if (canView) void loadRef.current();
    },
  );

  useEffect(() => {
    if (!canView) return;
    void loadRef.current();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadRef.current();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [canView]);

  const handleConflict = async (message: string) => {
    toast.error(message);
    await load();
  };

  const startAccept = async (order: IncomingOrder) => {
    try {
      const res = await apiClient.get<{ data: Array<{ cashRegister: OpenShiftRegister }> }>(
        '/api/cash-shifts/open',
      );
      const open = res.data.data.map((s) => s.cashRegister);
      if (open.length === 0) {
        toast.error('Abrí un turno de caja para poder aceptar pedidos');
        return;
      }
      setRegisters(open);
      setRegisterId(open[0]!.id);
      setAcceptTarget(order);
    } catch (err) {
      toast.error(errorMessage(err, 'No se pudieron cargar las cajas'));
    }
  };

  const confirmAccept = async () => {
    if (!acceptTarget || registerId === null) return;
    setBusyId(acceptTarget.id);
    try {
      await apiClient.post(`/api/web-orders/${acceptTarget.id}/accept`, { cashRegisterId: registerId });
      toast.success(`Pedido #${acceptTarget.ticketNumber} aceptado`);
      setAcceptTarget(null);
      await load();
    } catch (err) {
      setAcceptTarget(null);
      if (isConflict(err)) await handleConflict(errorMessage(err, 'El pedido ya fue resuelto'));
      else toast.error(errorMessage(err, 'No se pudo aceptar el pedido'));
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await apiClient.post(`/api/web-orders/${rejectTarget.id}/reject`, {
        reason: rejectReason.trim() || null,
      });
      toast.success(`Pedido #${rejectTarget.ticketNumber} rechazado`);
      setRejectTarget(null);
      setRejectReason('');
      await load();
    } catch (err) {
      setRejectTarget(null);
      if (isConflict(err)) await handleConflict(errorMessage(err, 'El pedido ya fue resuelto'));
      else toast.error(errorMessage(err, 'No se pudo rechazar el pedido'));
    } finally {
      setBusyId(null);
    }
  };

  const saveEdit = async (order: IncomingOrder, items: OrderItemEdit[], add: OrderItemAddition[]) => {
    setBusyId(order.id);
    try {
      await apiClient.patch(`/api/web-orders/${order.id}/items`, { items, add });
      toast.success(`Pedido #${order.ticketNumber} actualizado`);
      setEditTarget(null);
      await load();
    } catch (err) {
      setEditTarget(null);
      if (isConflict(err)) await handleConflict(errorMessage(err, 'El pedido ya no se puede modificar'));
      else toast.error(errorMessage(err, 'No se pudo modificar el pedido'));
    } finally {
      setBusyId(null);
    }
  };

  const confirmCharge = async () => {
    if (!chargeTarget) return;
    if (method === 'mp_qr') {
      setMpTarget({ order: chargeTarget, payment: null });
      setChargeTarget(null);
      return;
    }
    const total = Number(chargeTarget.totalAmount);
    const received = Number.parseFloat(cashReceived);
    if (method === 'cash' && !(received >= total)) {
      toast.error('El efectivo recibido no cubre el total');
      return;
    }
    setBusyId(chargeTarget.id);
    try {
      await apiClient.post(`/api/web-orders/${chargeTarget.id}/charge`, {
        paymentMethod: method,
        ...(method === 'cash' ? { cashReceived: received } : {}),
      });
      toast.success(`Pedido #${chargeTarget.ticketNumber} cobrado`);
      setChargeTarget(null);
      await load();
    } catch (err) {
      setChargeTarget(null);
      if (isConflict(err)) await handleConflict(errorMessage(err, 'No se pudo cobrar el pedido'));
      else toast.error(errorMessage(err, 'No se pudo cobrar el pedido'));
    } finally {
      setBusyId(null);
    }
  };

  const matchesType = (o: IncomingOrder) =>
    fulfillmentFilter === 'all' || (o.fulfillment ?? 'pickup') === fulfillmentFilter;
  const pending = orders.filter((o) => o.status === 'pending' && matchesType(o));
  const accepted = orders.filter((o) => o.status === 'open' && matchesType(o));
  const showPending = stateFilter !== 'open';
  const showAccepted = stateFilter !== 'pending';

  return (
    <PosShell title="Pedidos web">
      <div className="mx-auto max-w-5xl space-y-6 p-4 lg:p-6">
        {!canView ? (
          <p className="text-sm text-muted-foreground">No tenés permiso para ver los pedidos web.</p>
        ) : (
          <>
            <Segmented
              label="Vista"
              value={tab}
              options={[
                ['active', 'Activos'],
                ['history', 'Historial'],
              ]}
              onChange={setTab}
            />

            {tab === 'history' ? (
              <WebOrdersHistory />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <Segmented label="Tipo de pedido" value={fulfillmentFilter} options={FULFILLMENT_OPTIONS} onChange={setFulfillmentFilter} />
                  <Segmented
                    label="Estado"
                    value={stateFilter}
                    options={[
                      ['all', 'Todos'],
                      ['pending', 'Pendientes'],
                      ['open', 'Aceptados'],
                    ]}
                    onChange={setStateFilter}
                  />
                </div>

                {showPending && (
                  <section className="space-y-3">
                    <h2 className="text-sm font-medium text-muted-foreground">
                      Pendientes ({pending.length})
                    </h2>
                    {loaded && pending.length === 0 && (
                      <p className="text-sm text-muted-foreground">No hay pedidos nuevos.</p>
                    )}
                    <ul className="space-y-2">
                      {pending.map((order) => (
                        <WebOrderRow
                          key={order.id}
                          order={order}
                          actions={
                            <div className="flex flex-wrap gap-2">
                              <WhatsAppButton order={order} />
                              <EditOrderButton
                                order={order}
                                disabled={busyId === order.id || !canDecide}
                                onEdit={setEditTarget}
                              />
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyId === order.id || !canDecide}
                                onClick={() => {
                                  setRejectReason('');
                                  setRejectTarget(order);
                                }}
                              >
                                Rechazar
                              </Button>
                              <Button
                                size="sm"
                                disabled={busyId === order.id || !canDecide}
                                onClick={() => void startAccept(order)}
                              >
                                Aceptar
                              </Button>
                            </div>
                          }
                        />
                      ))}
                    </ul>
                  </section>
                )}

                {showAccepted && (
                  <section className="space-y-3">
                    <h2 className="text-sm font-medium text-muted-foreground">
                      Aceptados, listos para cobrar ({accepted.length})
                    </h2>
                    {loaded && accepted.length === 0 && (
                      <p className="text-sm text-muted-foreground">No hay pedidos aceptados sin cobrar.</p>
                    )}
                    <ul className="space-y-2">
                      {accepted.map((order) => (
                        <WebOrderRow
                          key={order.id}
                          order={order}
                          onPrepChanged={() => void load()}
                          actions={
                            <div className="flex flex-wrap gap-2">
                              <WhatsAppButton order={order} />
                              <EditOrderButton
                                order={order}
                                disabled={busyId === order.id || !canDecide}
                                onEdit={setEditTarget}
                              />
                              <Button
                                size="sm"
                                disabled={busyId === order.id || !canCharge}
                                onClick={() => {
                                  setMethod('cash');
                                  setCashReceived('');
                                  setChargeTarget(order);
                                }}
                              >
                                Cobrar
                              </Button>
                            </div>
                          }
                        />
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>

      <EditWebOrderDialog
        order={editTarget}
        saving={busyId !== null}
        onClose={() => setEditTarget(null)}
        onSave={(order, items, add) => void saveEdit(order, items, add)}
      />

      <ResponsiveDialog
        open={Boolean(acceptTarget)}
        onOpenChange={(o) => !o && setAcceptTarget(null)}
        title={`Aceptar pedido #${acceptTarget?.ticketNumber ?? ''}`}
        description="Elegí la caja (con turno abierto) donde se registra el pedido."
        className="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            {registers.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="accept-register"
                  checked={registerId === r.id}
                  onChange={() => setRegisterId(r.id)}
                />
                {r.name}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAcceptTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmAccept} disabled={busyId !== null}>
              Aceptar pedido
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(o) => !o && setRejectTarget(null)}
        title={`Rechazar pedido #${rejectTarget?.ticketNumber ?? ''}`}
        description="El motivo es opcional."
        className="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Motivo</Label>
            <Input
              id="reject-reason"
              maxLength={255}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ej: sin stock"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmReject} disabled={busyId !== null}>
              Rechazar pedido
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={Boolean(chargeTarget)}
        onOpenChange={(o) => !o && setChargeTarget(null)}
        title={`Cobrar pedido #${chargeTarget?.ticketNumber ?? ''}`}
        description={chargeTarget ? `Total ${formatARS(Number(chargeTarget.totalAmount))}` : undefined}
        className="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(mpEnabled ? [...MANUAL_METHODS, 'mp_qr' as PaymentMethod] : MANUAL_METHODS).map((m) => (
              <Button
                key={m}
                type="button"
                variant={method === m ? 'default' : 'outline'}
                onClick={() => setMethod(m)}
              >
                {METHOD_LABELS[m]}
              </Button>
            ))}
          </div>
          {method === 'cash' && (
            <div className="space-y-1.5">
              <Label htmlFor="incoming-cash">Efectivo recibido (ARS)</Label>
              <Input
                id="incoming-cash"
                type="number"
                min={0}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setChargeTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmCharge} disabled={busyId !== null}>
              {method === 'mp_qr' ? 'Mostrar QR' : 'Confirmar cobro'}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      {mpTarget && (
        <MpQrDialog
          open
          orderId={mpTarget.order.id}
          amount={Number(mpTarget.order.totalAmount)}
          payment={mpTarget.payment}
          onPaymentChange={(payment) => setMpTarget((cur) => (cur ? { ...cur, payment } : cur))}
          onPaid={() => {
            toast.success(`Pedido #${mpTarget.order.ticketNumber} cobrado`);
            setMpTarget(null);
            void load();
          }}
          onClose={() => setMpTarget(null)}
        />
      )}
    </PosShell>
  );
}
