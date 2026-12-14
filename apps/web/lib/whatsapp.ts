/**
 * Digits-only international number for wa.me. Local Argentine numbers (10 digits, with or without
 * a leading 0) get the 54 9 mobile prefix; anything that already carries a country code is kept.
 */
export function normalizeWhatsAppPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `549${digits}`;
  return digits.length >= 8 ? digits : null;
}

interface ContactOrder {
  ticketNumber: number;
  fulfillment: 'pickup' | 'delivery' | null;
  deliveryAddress: string | null;
  items: Array<{ quantity: number; productNameSnapshot: string }>;
}

/** Generic opener from the business to the customer; the cashier writes the reason afterwards. */
export function buildContactMessage(order: ContactOrder): string {
  const items = order.items.map((i) => `${i.quantity} x ${i.productNameSnapshot}`).join(', ');
  const destination =
    order.fulfillment === 'delivery' && order.deliveryAddress?.trim()
      ? `hacia la dirección ${order.deliveryAddress.trim()}`
      : 'para retirar en el local';
  return `Hola, me comunico por el pedido #${order.ticketNumber} que contiene ${items}, ${destination}.`;
}

/** wa.me link with the predefined message, or null when the order has no usable phone. */
export function buildContactUrl(order: ContactOrder & { customerPhone: string | null }): string | null {
  const phone = order.customerPhone ? normalizeWhatsAppPhone(order.customerPhone) : null;
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildContactMessage(order))}`;
}
