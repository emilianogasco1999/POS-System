'use client';

import type { PaymentMethod, PrepStatus } from '@tano/shared';
import { format } from 'date-fns';
import { formatARS, usePosStore } from '@/core/store/pos.store';

export interface PrintableOrder {
  id: number;
  ticketNumber: number;
  paymentMethod: PaymentMethod;
  totalAmount: string | number;
  status?: 'open' | 'pending' | 'paid' | 'cancelled';
  createdAt: string;
  cashRegister?: { name: string };
  createdBy?: { name: string };
  /** Where it was sold (present on orders loaded from the API). */
  channel?: 'pos' | 'web';
  fulfillment?: 'pickup' | 'delivery' | null;
  tableId?: number | null;
  accountName?: string | null;
  customerName?: string | null;
  table?: { name: string } | null;
  items: Array<{
    id: number;
    productNameSnapshot: string;
    unitPrice: string | number;
    quantity: number;
    subtotal: string | number;
    note?: string | null;
    prepStatus?: PrepStatus;
    pickedUpBy?: { id: number; name: string } | null;
    deliveredBy?: { id: number; name: string } | null;
  }>;
}

const METHOD_LABELS: Record<PrintableOrder['paymentMethod'], string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'Pago QR',
  mp_qr: 'QR Mercado Pago',
};

export function ThermalReceipt({
  order,
  cashReceived,
  printable = false,
}: {
  order: PrintableOrder;
  cashReceived?: number;
  printable?: boolean;
}) {
  const { tenant } = usePosStore();
  const total = Number(order.totalAmount);
  const ticketCode = `#0001-${String(order.ticketNumber).padStart(8, '0')}`;
  const change = cashReceived && cashReceived > total ? cashReceived - total : 0;

  return (
    <div
      id={printable ? 'thermal-receipt-print' : undefined}
      className="mx-auto w-[300px] rounded-md border border-border bg-white p-4 font-mono text-[11px] text-zinc-900"
    >
      <div className="flex flex-col items-center text-center">
        <div className="mb-1 flex h-8 w-8 items-center justify-center rounded-md bg-zinc-950 text-sm font-extrabold text-white">
          T
        </div>
        <p className="text-sm font-bold tracking-tight uppercase">
          {tenant?.businessName ?? 'TANO BAR'}
        </p>
        <p className="text-[10px] text-zinc-500">
          {order.status === 'cancelled' ? 'COMPROBANTE ANULADO' : 'Comprobante de Consumo'}
        </p>
      </div>

      <p className="my-2 text-center text-[10px] text-zinc-400">
        ------------------------------------
      </p>

      <div className="space-y-0.5 text-[10px]">
        <div className="flex justify-between font-bold">
          <span>TICKET N°</span>
          <span>{ticketCode}</span>
        </div>
        <div className="flex justify-between text-zinc-600">
          <span>Fecha:</span>
          <span>{format(new Date(order.createdAt), 'dd/MM/yyyy HH:mm')}</span>
        </div>
        <div className="flex justify-between text-zinc-600">
          <span>Caja:</span>
          <span>{order.cashRegister?.name ?? 'Caja'}</span>
        </div>
        <div className="flex justify-between text-zinc-600">
          <span>Cajero:</span>
          <span>{order.createdBy?.name ?? 'Cajero'}</span>
        </div>
        {order.customerName && (
          <div className="flex justify-between text-zinc-600">
            <span>Cliente:</span>
            <span className="truncate pl-2 font-medium text-zinc-900">{order.customerName}</span>
          </div>
        )}
      </div>

      <p className="my-2 text-center text-[10px] text-zinc-400">
        ------------------------------------
      </p>

      <div className="space-y-1.5">
        <div className="flex justify-between text-[10px] font-bold text-zinc-500">
          <span>CANT  DESCRIPCIÓN</span>
          <span>IMPORTE</span>
        </div>
        {order.items.map((item) => (
          <div key={item.id} className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span className="truncate font-medium">
                {item.quantity}x {item.productNameSnapshot}
              </span>
              <span className="shrink-0 font-semibold">{formatARS(Number(item.subtotal))}</span>
            </div>
            {item.note && (
              <p className="pl-3 text-[10px] italic text-zinc-600">Nota: {item.note}</p>
            )}
          </div>
        ))}
      </div>

      <p className="my-2 text-center text-[10px] text-zinc-400">
        ------------------------------------
      </p>

      <div className="flex items-center justify-between rounded bg-zinc-100 px-2 py-1.5 font-bold">
        <span className="text-xs">TOTAL</span>
        <span className="text-sm">{formatARS(total)}</span>
      </div>

      <div className="mt-2 space-y-0.5 text-[10px] text-zinc-600">
        <div className="flex justify-between">
          <span>Medio de pago:</span>
          <span className="font-semibold text-zinc-900">
            {METHOD_LABELS[order.paymentMethod]}
          </span>
        </div>
        {order.paymentMethod === 'cash' && cashReceived !== undefined && cashReceived > 0 && (
          <>
            <div className="flex justify-between">
              <span>Recibido:</span>
              <span>{formatARS(cashReceived)}</span>
            </div>
            <div className="flex justify-between font-semibold text-emerald-700">
              <span>Vuelto:</span>
              <span>{formatARS(change)}</span>
            </div>
          </>
        )}
      </div>

      <p className="my-2 text-center text-[10px] text-zinc-400">
        ------------------------------------
      </p>
      <p className="text-center text-[10px] font-bold">¡Gracias por tu visita!</p>
      <p className="text-center text-[9px] text-zinc-500">
        Documento no válido como factura · Tano
      </p>
    </div>
  );
}
