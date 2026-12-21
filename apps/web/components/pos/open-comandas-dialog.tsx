'use client';

import { useState } from 'react';
import { Banknote, CreditCard, Landmark, Plus, QrCode, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
import { errorText, type ManualChargeMethod } from '@/core/api/payments';
import type { PrintableOrder } from '@/features/orders/presentation/components/thermal-receipt';
import { formatARS } from '@/lib/format';

const METHODS: ReadonlyArray<{ value: ManualChargeMethod; label: string; icon: typeof Banknote }> = [
  { value: 'cash', label: 'Efectivo', icon: Banknote },
  { value: 'transfer', label: 'Transferencia', icon: Landmark },
  { value: 'card', label: 'Tarjeta', icon: CreditCard },
  { value: 'qr', label: 'QR', icon: QrCode },
];

const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

interface OpenComandasDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: PrintableOrder[];
  loading: boolean;
  /** Items in the cart: lets the cashier add a new round to an existing comanda. */
  cartCount: number;
  onAddCart: (order: PrintableOrder) => Promise<void>;
  /** Called with the paid order so the page can print the ticket. */
  onCharged: (order: PrintableOrder) => void;
  onVoid: (order: PrintableOrder) => void;
}

/** Comandas of the Caja waiting to be charged (Standard plan: the status belongs to the comanda, not to each item). */
export function OpenComandasDialog({
  open,
  onOpenChange,
  orders,
  loading,
  cartCount,
  onAddCart,
  onCharged,
  onVoid,
}: OpenComandasDialogProps) {
  const [chargingId, setChargingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function charge(order: PrintableOrder, method: ManualChargeMethod) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiClient.post<{ data: PrintableOrder }>(`/api/orders/${order.id}/charge`, {
        paymentMethod: method,
      });
      setChargingId(null);
      onCharged(res.data.data);
    } catch (err) {
      toast.error(errorText(err, 'No se pudo cobrar la comanda'));
    } finally {
      setBusy(false);
    }
  }

  async function addCart(order: PrintableOrder) {
    if (busy) return;
    setBusy(true);
    try {
      await onAddCart(order);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Comandas abiertas"
      description="Sin cobrar todavía. Al cobrarlas pasan a pagadas."
      className="sm:max-w-xl"
    >
      {loading && orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Cargando…</p>
      ) : orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No hay comandas abiertas.</p>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li key={order.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {order.customerName ?? 'Sin nombre'}{' '}
                    <span className="font-mono text-xs font-normal text-muted-foreground">#{order.ticketNumber}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {timeFormat.format(new Date(order.createdAt))}
                    {order.createdBy ? ` · ${order.createdBy.name}` : ''}
                  </p>
                </div>
                <span className="text-base font-semibold tabular-nums">{formatARS(Number(order.totalAmount))}</span>
              </div>

              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                {order.items.map((item) => (
                  <li key={item.id}>
                    {item.quantity} × {item.productNameSnapshot}
                    {item.note ? ` — ${item.note}` : ''}
                  </li>
                ))}
              </ul>

              {chargingId === order.id ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs font-medium">Cobrar {formatARS(Number(order.totalAmount))} con:</p>
                  <div className="grid grid-cols-2 gap-2">
                    {METHODS.map(({ value, label, icon: Icon }) => (
                      <Button
                        key={value}
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void charge(order, value)}
                        className="gap-1.5"
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </Button>
                    ))}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setChargingId(null)} disabled={busy}>
                    Volver
                  </Button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={() => setChargingId(order.id)} disabled={busy}>
                    Cobrar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || cartCount === 0}
                    onClick={() => void addCart(order)}
                    title={cartCount === 0 ? 'Cargá productos en el carrito para agregarlos' : undefined}
                    className="gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar carrito
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onVoid(order)}
                    className="ml-auto gap-1 text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                    Anular
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </ResponsiveDialog>
  );
}
