'use client';

import { Bike, Clock, MapPin, Phone, ShoppingBag, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatARS } from '@/core/store/pos.store';

export interface IncomingOrder {
  id: number;
  ticketNumber: number;
  status: 'pending' | 'open';
  totalAmount: string | number;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  customerNote: string | null;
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

interface IncomingOrderCardProps {
  order: IncomingOrder;
  busy: boolean;
  onAccept?: (order: IncomingOrder) => void;
  onReject?: (order: IncomingOrder) => void;
  onCharge?: (order: IncomingOrder) => void;
}

export function IncomingOrderCard({ order, busy, onAccept, onReject, onCharge }: IncomingOrderCardProps) {
  const time = new Date(order.createdAt).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-bold">Pedido #{order.ticketNumber}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" /> {time}
          </p>
        </div>
        <Badge variant="secondary" className="gap-1">
          {order.fulfillment === 'delivery' ? (
            <Bike className="h-3 w-3" />
          ) : (
            <ShoppingBag className="h-3 w-3" />
          )}
          {order.fulfillment === 'delivery' ? 'Delivery' : 'Retiro'}
        </Badge>
      </header>

      <div className="space-y-1 text-sm">
        <p className="flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-muted-foreground" /> {order.customerName ?? 'Sin nombre'}
        </p>
        {order.customerPhone && (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <Phone className="h-3.5 w-3.5" /> {order.customerPhone}
          </p>
        )}
        {order.fulfillment === 'delivery' && order.deliveryAddress && (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" /> {order.deliveryAddress}
          </p>
        )}
      </div>

      <ul className="space-y-1 border-y border-border py-2 text-sm">
        {order.items.map((item) => (
          <li key={item.id}>
            <div className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.productNameSnapshot}
              </span>
              <span className="text-muted-foreground">{formatARS(Number(item.subtotal))}</span>
            </div>
            {item.note && <p className="text-xs italic text-muted-foreground">Nota: {item.note}</p>}
          </li>
        ))}
      </ul>
      {order.customerNote && (
        <p className="text-xs italic text-muted-foreground">Nota del pedido: {order.customerNote}</p>
      )}

      <footer className="flex items-center justify-between gap-2">
        <span className="text-base font-bold">{formatARS(Number(order.totalAmount))}</span>
        {order.status === 'pending' ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => onReject?.(order)}>
              Rechazar
            </Button>
            <Button size="sm" disabled={busy} onClick={() => onAccept?.(order)}>
              Aceptar
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {order.cashRegister && (
              <span className="text-xs text-muted-foreground">{order.cashRegister.name}</span>
            )}
            <Button size="sm" disabled={busy} onClick={() => onCharge?.(order)}>
              Cobrar
            </Button>
          </div>
        )}
      </footer>
    </article>
  );
}
