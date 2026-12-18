import type { ManualPaymentMethod } from '@tano/shared';

export interface WhatsAppOrderMessageInput {
  ticketNumber: number;
  items: Array<{ quantity: number; name: string; note?: string | null }>;
  totalAmount: number;
  fulfillment: 'pickup' | 'delivery';
  deliveryAddress?: string | null;
  customerName: string;
  customerPhone: string;
  customerNote?: string | null;
  paymentMethod?: ManualPaymentMethod;
  cashPaidWith?: number | null;
}

const PAYMENT_LABELS: Record<ManualPaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'QR',
};

function formatARS(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2,
  }).format(value);
}

/** Plain-text WhatsApp message (WhatsApp *bold* allowed) the customer sends to the business. */
export function buildWhatsAppMessage(input: WhatsAppOrderMessageInput): string {
  const lines: string[] = [`Hola! Hice el pedido *#${input.ticketNumber}*:`, ''];

  for (const item of input.items) {
    const note = item.note?.trim();
    lines.push(`${item.quantity} x ${item.name}${note ? ` (${note})` : ''}`);
  }

  lines.push('', `*Total:* ${formatARS(input.totalAmount)}`);

  if (input.paymentMethod) {
    const label = PAYMENT_LABELS[input.paymentMethod];
    if (input.paymentMethod === 'cash' && input.cashPaidWith != null && input.cashPaidWith > 0) {
      const change = Math.max(0, input.cashPaidWith - input.totalAmount);
      lines.push(
        `*Forma de pago:* ${label} (abona con ${formatARS(input.cashPaidWith)}${
          change > 0 ? ` · vuelto ${formatARS(change)}` : ' · justo'
        })`,
      );
    } else {
      lines.push(`*Forma de pago:* ${label}`);
    }
  }

  if (input.fulfillment === 'delivery') {
    lines.push(`*Modalidad:* Delivery - ${input.deliveryAddress?.trim() ?? ''}`);
  } else {
    lines.push('*Modalidad:* Retiro');
  }

  lines.push(`*Nombre:* ${input.customerName}`, `*Teléfono:* ${input.customerPhone}`);

  const customerNote = input.customerNote?.trim();
  if (customerNote) lines.push(`*Nota:* ${customerNote}`);

  return lines.join('\n');
}
