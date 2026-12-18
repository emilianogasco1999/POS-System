'use client';

import { useState, type ReactNode } from 'react';
import type { PaymentMethod, WebOrderHistoryStatus } from '@tano/shared';
import {
  ArrowLeftRight,
  Banknote,
  Bike,
  ChevronRight,
  CreditCard,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  QrCode,
  ShoppingBag,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatARS } from '@/core/store/pos.store';
import { buildContactUrl } from '@/lib/whatsapp';
import { cn } from '@/lib/utils';

export interface WebOrder {
  id: number;
  ticketNumber: number;
  status: 'pending' | 'open' | 'paid' | 'cancelled';
  /** Only the history endpoint derives it. */
  webStatus?: WebOrderHistoryStatus;
  totalAmount: string | number;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  customerNote: string | null;
  cancelReason?: string | null;
  paymentMethod?: PaymentMethod;
  cashPaidWith?: string | number | null;
  createdAt: string;
  cashRegister: { id: number; name: string } | null;
  items: Array<{
    id: number;
    productNameSnapshot: string;
    quantity: number;
    subtotal: string | number;
    note: string | null;
  }>;
}

/** Orders in the active list (pending or accepted, not yet charged). */
export type IncomingOrder = WebOrder & { status: 'pending' | 'open' };

export const WEB_STATUS_LABEL: Record<WebOrderHistoryStatus, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptado',
  paid: 'Cobrado',
  rejected: 'Rechazado',
  voided: 'Anulado',
};

const WEB_STATUS_CLASS: Record<WebOrderHistoryStatus, string> = {
  pending: 'bg-warning-bg text-warning-ink',
  accepted: 'bg-info-bg text-info-ink',
  paid: 'bg-success-bg text-success-ink',
  rejected: 'bg-destructive-bg text-destructive-ink',
  voided: 'bg-secondary text-muted-foreground',
};

const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
  mp_qr: 'QR Mercado Pago',
};

function PaymentIcon({ method }: { method: PaymentMethod }) {
  switch (method) {
    case 'cash':
      return <Banknote className="h-3 w-3" aria-hidden />;
    case 'transfer':
      return <ArrowLeftRight className="h-3 w-3" aria-hidden />;
    case 'card':
      return <CreditCard className="h-3 w-3" aria-hidden />;
    case 'qr':
    case 'mp_qr':
      return <QrCode className="h-3 w-3" aria-hidden />;
  }
}

interface WebOrderRowProps {
  order: WebOrder;
  /** Buttons on the right (Aceptar, Rechazar, Cobrar). */
  actions?: ReactNode;
  /** Show the date next to the time (history spans several days). */
  showDate?: boolean;
  /** Show the chosen payment method (and change for cash) on the row. */
  showPaymentMethod?: boolean;
}

function summarize(order: WebOrder): string {
  return order.items.map((i) => `${i.quantity}× ${i.productNameSnapshot}`).join(', ');
}

/** One order per line; the detail (contact, address, notes, items) opens on click. */
export function WebOrderRow({ order, actions, showDate = false, showPaymentMethod = false }: WebOrderRowProps) {
  const [expanded, setExpanded] = useState(false);
  const created = new Date(order.createdAt);
  const time = created.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const date = created.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  const isDelivery = order.fulfillment === 'delivery';
  const TypeIcon = isDelivery ? Bike : ShoppingBag;
  const totalAmount = Number(order.totalAmount);
  const cashPaidWith = order.cashPaidWith != null ? Number(order.cashPaidWith) : null;
  const cashChange =
    order.paymentMethod === 'cash' && cashPaidWith !== null && cashPaidWith >= totalAmount
      ? cashPaidWith - totalAmount
      : null;

  return (
    <li className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={`Pedido #${order.ticketNumber}, ${expanded ? 'ocultar' : 'ver'} detalle`}
          className="flex min-w-0 flex-1 basis-64 items-center gap-2.5 text-left"
        >
          <ChevronRight
            className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')}
          />
          <div className={cn('shrink-0', showDate ? 'w-28' : 'w-16')}>
            <p className="font-mono text-sm font-medium">#{order.ticketNumber}</p>
            <p className="whitespace-nowrap text-xs text-muted-foreground">{showDate ? `${date} ${time}` : time}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{order.customerName ?? 'Sin nombre'}</p>
            <p className="truncate text-xs text-muted-foreground">{summarize(order)}</p>
          </div>
        </button>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Badge variant="secondary" className="gap-1">
            <TypeIcon className="h-3 w-3" />
            {isDelivery ? 'Delivery' : 'Retiro'}
          </Badge>
          {order.webStatus && (
            <Badge variant="secondary" className={WEB_STATUS_CLASS[order.webStatus]}>
              {WEB_STATUS_LABEL[order.webStatus]}
            </Badge>
          )}
          {showPaymentMethod && order.paymentMethod && (
            <Badge variant="outline" className="gap-1">
              <PaymentIcon method={order.paymentMethod} />
              <span>{PAYMENT_METHOD_LABEL[order.paymentMethod]}</span>
              {cashChange !== null && cashChange > 0 && (
                <span className="text-muted-foreground">· vuelto {formatARS(cashChange)}</span>
              )}
            </Badge>
          )}
          <span className="min-w-20 text-right text-sm font-semibold tabular-nums">{formatARS(Number(order.totalAmount))}</span>
          {actions}
        </div>
      </div>

      {expanded && (
        <div className="space-y-2 border-t border-border px-3 py-3 text-sm">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
            {order.customerPhone && (
              <span className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> {order.customerPhone}
              </span>
            )}
            {isDelivery && order.deliveryAddress && (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {order.deliveryAddress}
              </span>
            )}
            {order.cashRegister && <span>Caja: {order.cashRegister.name}</span>}
            {order.paymentMethod && (
              <span>
                Pago: {PAYMENT_METHOD_LABEL[order.paymentMethod]}
                {cashPaidWith !== null && order.paymentMethod === 'cash' && (
                  <>
                    {' '}
                    (abona con {formatARS(cashPaidWith)}
                    {cashChange !== null && cashChange > 0 ? ` · vuelto ${formatARS(cashChange)}` : ''})
                  </>
                )}
              </span>
            )}
          </div>
          <ul className="space-y-1">
            {order.items.map((item) => (
              <li key={item.id}>
                <div className="flex justify-between gap-2">
                  <span>
                    {item.quantity} × {item.productNameSnapshot}
                  </span>
                  <span className="text-muted-foreground">{formatARS(Number(item.subtotal))}</span>
                </div>
                {item.note && <p className="text-xs text-muted-foreground">Nota: {item.note}</p>}
              </li>
            ))}
          </ul>
          {order.customerNote && (
            <p className="text-xs text-muted-foreground">Nota del pedido: {order.customerNote}</p>
          )}
          {order.cancelReason && (
            <p className="text-xs text-muted-foreground">Motivo: {order.cancelReason}</p>
          )}
        </div>
      )}
    </li>
  );
}

/** Opens WhatsApp on the customer's number with the predefined opener; hidden without a usable phone. */
export function WhatsAppButton({ order }: { order: WebOrder }) {
  const url = buildContactUrl(order);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`WhatsApp al cliente del pedido #${order.ticketNumber}`}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-sm font-medium text-success-ink transition-colors hover:bg-success-bg"
    >
      <MessageCircle className="h-4 w-4" />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  );
}

export function EditOrderButton({ order, disabled, onEdit }: { order: IncomingOrder; disabled?: boolean; onEdit: (order: IncomingOrder) => void }) {
  return (
    <Button variant="outline" size="sm" disabled={disabled} onClick={() => onEdit(order)}>
      <Pencil className="mr-1 h-3.5 w-3.5" />
      Modificar
    </Button>
  );
}
