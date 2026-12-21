'use client';

import type { PaperWidthMm, PaymentMethod, PrepStatus } from '@tano/shared';
import { format } from 'date-fns';
import { usePaperWidth } from '@/core/print/paper-width';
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
    /** Null when the line has no price of its own (a fraction shared between people of a split bill). */
    subtotal: string | number | null;
    /** Replaces the default "<quantity>x" prefix, e.g. "1/2" for half a portion. */
    quantityLabel?: string;
    note?: string | null;
    prepStatus?: PrepStatus;
    pickedUpBy?: { id: number; name: string } | null;
    deliveredBy?: { id: number; name: string } | null;
  }>;
}

/** One part of a split bill: its ticket shows "Parte N de M" and, for equal parts, the whole account total. */
export interface ReceiptPart {
  label: string;
  partNumber: number;
  totalParts: number;
  /** Set when the lines are the whole account (equal parts), so the part amount is read against it. */
  accountTotal?: number;
}

export type ReceiptKind = 'pre_account' | 'receipt';

const METHOD_LABELS: Record<PrintableOrder['paymentMethod'], string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'Pago QR',
  mp_qr: 'QR Mercado Pago',
};

/**
 * Printable width of each paper: thermal heads leave a margin on the sides, so the layout uses less than the
 * paper width. Sizes are in mm so the same markup is exact on screen preview and on the printer.
 */
const LAYOUT: Record<PaperWidthMm, { content: number; font: number }> = {
  58: { content: 48, font: 10 },
  80: { content: 72, font: 11 },
};

function Row({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-2 ${strong ? 'font-bold' : 'text-zinc-600'}`}>
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-zinc-900">{children}</span>
    </div>
  );
}

const Divider = () => <div role="separator" className="my-2 border-t border-dashed border-zinc-500" />;

export function ThermalReceipt({
  order,
  kind = 'receipt',
  cashReceived,
  printable = false,
  paperWidthMm,
  part,
  issuedAt,
}: {
  order: PrintableOrder;
  /** `pre_account` is the bill to review before paying: no payment data. */
  kind?: ReceiptKind;
  cashReceived?: number;
  printable?: boolean;
  /** Defaults to the width chosen on this device. */
  paperWidthMm?: PaperWidthMm;
  part?: ReceiptPart;
  /** Date shown on the ticket; defaults to when the order was created. */
  issuedAt?: Date | string;
}) {
  const { tenant } = usePosStore();
  const deviceWidth = usePaperWidth((s) => s.paperWidthMm);
  const width = paperWidthMm ?? deviceWidth;
  const { content, font } = LAYOUT[width];
  const total = Number(order.totalAmount);
  const ticketCode = `#0001-${String(order.ticketNumber).padStart(8, '0')}`;
  const change = cashReceived && cashReceived > total ? cashReceived - total : 0;
  const isPreAccount = kind === 'pre_account';
  const isTableOrder = Boolean(order.table?.name || order.accountName);
  const cashRegisterName = order.cashRegister?.name ?? (isTableOrder ? undefined : 'Caja');
  const operatorName = order.createdBy?.name ?? (isTableOrder ? undefined : 'Cajero');

  return (
    <div
      id={printable ? 'thermal-receipt-print' : undefined}
      data-paper-width={width}
      className="mx-auto rounded-md border border-border bg-white p-[3mm] font-mono text-zinc-900"
      style={{ boxSizing: 'content-box', width: `${content}mm`, fontSize: `${font}px`, lineHeight: 1.35 }}
    >
      {/* Makes the browser print dialog default to this paper; the stylesheet only has the 80 mm fallback. */}
      {printable && <style>{`@page { size: ${width}mm auto; margin: 0; }`}</style>}

      <div className="flex flex-col items-center text-center">
        <p className="break-words text-[1.25em] font-bold tracking-tight uppercase">{tenant?.businessName ?? 'TANO BAR'}</p>
        <p className="font-bold uppercase">
          {order.status === 'cancelled' ? 'Comprobante anulado' : isPreAccount ? 'Cuenta a pagar' : 'Comprobante de consumo'}
        </p>
      </div>

      <Divider />

      <div className="space-y-0.5">
        {order.table?.name && <Row label="Mesa:" strong>{order.table.name}</Row>}
        {order.accountName && <Row label="Cuenta:" strong>{order.accountName}</Row>}
        <Row label="Ticket N°:" strong>{ticketCode}</Row>
        <Row label="Fecha:">{format(new Date(issuedAt ?? order.createdAt), 'dd/MM/yyyy HH:mm')}</Row>
        {cashRegisterName && <Row label="Caja:">{cashRegisterName}</Row>}
        {operatorName && <Row label={isTableOrder ? 'Atendió:' : 'Cajero:'}>{operatorName}</Row>}
        {order.customerName && <Row label="Cliente:">{order.customerName}</Row>}
        {part && <Row label="Parte:" strong>{`${part.label} (${part.partNumber} de ${part.totalParts})`}</Row>}
      </div>

      <Divider />

      <div className="space-y-1.5">
        {part?.accountTotal !== undefined && <p className="font-bold uppercase text-zinc-600">Detalle de la cuenta</p>}
        <div className="flex justify-between gap-2 font-bold text-zinc-500">
          <span>DESCRIPCIÓN</span>
          <span>IMPORTE</span>
        </div>
        {order.items.map((item) => (
          <div key={item.id} className="space-y-0.5">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 flex-1 break-words font-medium">
                {item.quantityLabel ?? `${item.quantity}x`} {item.productNameSnapshot}
              </span>
              {item.subtotal !== null && (
                <span className="shrink-0 whitespace-nowrap font-semibold">{formatARS(Number(item.subtotal))}</span>
              )}
            </div>
            {item.note && <p className="break-words pl-3 italic text-zinc-600">Nota: {item.note}</p>}
          </div>
        ))}
      </div>

      <Divider />

      {part?.accountTotal !== undefined && (
        <div className="mb-1 flex items-start justify-between gap-2 text-zinc-600">
          <span>Total de la cuenta</span>
          <span className="shrink-0 whitespace-nowrap">{formatARS(part.accountTotal)}</span>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 rounded bg-zinc-100 px-1.5 py-1.5 font-bold">
        <span>{part ? 'TOTAL DE LA PARTE' : 'TOTAL'}</span>
        <span className="shrink-0 whitespace-nowrap text-[1.2em]">{formatARS(total)}</span>
      </div>

      {!isPreAccount && (
        <div className="mt-2 space-y-0.5 text-zinc-600">
          <Row label="Medio de pago:">{METHOD_LABELS[order.paymentMethod]}</Row>
          {order.paymentMethod === 'cash' && cashReceived !== undefined && cashReceived > 0 && (
            <>
              <Row label="Recibido:">{formatARS(cashReceived)}</Row>
              <Row label="Vuelto:" strong>{formatARS(change)}</Row>
            </>
          )}
        </div>
      )}

      <Divider />
      <p className="text-center font-bold">{isPreAccount ? 'Revisá tu consumo antes de pagar' : '¡Gracias por tu visita!'}</p>
      <p className="mt-1.5 break-words border-2 border-zinc-900 px-1 py-1 text-center text-[1.1em] font-extrabold uppercase">
        No válido como factura
      </p>
    </div>
  );
}
