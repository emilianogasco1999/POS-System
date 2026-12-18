import { describe, expect, it } from 'vitest';
import { buildWhatsAppMessage } from '../src/domain/whatsapp-message.js';

const base = {
  ticketNumber: 12,
  items: [
    { quantity: 2, name: 'Fernet con coca', note: 'sin hielo' },
    { quantity: 1, name: 'Papas', note: null },
  ],
  totalAmount: 15500,
  fulfillment: 'pickup' as const,
  deliveryAddress: null,
  customerName: 'Ana',
  customerPhone: '+54 9 11 5555-1234',
  customerNote: null,
};

describe('buildWhatsAppMessage', () => {
  it('includes ticket number, items with quantity and note, total, modality and customer data', () => {
    const msg = buildWhatsAppMessage(base);
    expect(msg).toContain('#12');
    expect(msg).toContain('2 x Fernet con coca (sin hielo)');
    expect(msg).toContain('1 x Papas');
    expect(msg).not.toContain('Papas (');
    expect(msg).toMatch(/15\.500,00/);
    expect(msg).toContain('Retiro');
    expect(msg).toContain('Ana');
    expect(msg).toContain('+54 9 11 5555-1234');
  });

  it('shows Delivery with the address and the order note', () => {
    const msg = buildWhatsAppMessage({
      ...base,
      fulfillment: 'delivery',
      deliveryAddress: 'Alberdi 123',
      customerNote: 'Tocar timbre',
    });
    expect(msg).toContain('Delivery');
    expect(msg).toContain('Alberdi 123');
    expect(msg).toContain('Tocar timbre');
    expect(msg).not.toContain('Retiro');
  });

  it('includes payment method and cash change when provided', () => {
    const cashMsg = buildWhatsAppMessage({
      ...base,
      paymentMethod: 'cash',
      cashPaidWith: 20000,
    });
    expect(cashMsg).toContain('Efectivo');
    expect(cashMsg).toMatch(/20\.000,00/);
    expect(cashMsg).toMatch(/4\.500,00/);

    const transferMsg = buildWhatsAppMessage({
      ...base,
      paymentMethod: 'transfer',
    });
    expect(transferMsg).toContain('Transferencia');
  });
});
