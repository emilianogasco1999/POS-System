import { apiClient } from '@/core/api/api.client';

export type MpPaymentStatus = 'pending' | 'approved' | 'cancelled' | 'expired' | 'failed';

export interface MpPayment {
  id: number;
  orderId: number;
  status: MpPaymentStatus;
  amount: string | number;
  qrData: string;
  expiresAt: string;
  approvedAt?: string | null;
  needsReview?: boolean;
}

export type ManualChargeMethod = 'cash' | 'transfer' | 'card' | 'qr';

export function errorCode(err: unknown): string | undefined {
  return (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
}

/** True when the API answered 404: the resource is gone (e.g. an order emptied by a move, or voided). */
export function isNotFound(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 404;
}

export function errorText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

export async function fetchMpEnabled(): Promise<boolean> {
  try {
    const res = await apiClient.get<{ data: { mercadoPagoEnabled: boolean } }>(
      '/api/payment-settings/status',
    );
    return Boolean(res.data.data.mercadoPagoEnabled);
  } catch {
    return false;
  }
}

export async function createMpQr(orderId: number): Promise<MpPayment> {
  const res = await apiClient.post<{ data: MpPayment }>(`/api/orders/${orderId}/mp-qr`);
  return res.data.data;
}

export async function getPayment(paymentId: number): Promise<MpPayment> {
  const res = await apiClient.get<{ data: MpPayment }>(`/api/payments/${paymentId}`);
  return res.data.data;
}

/** Resolves with the cancelled payment, or with the approved one when it was paid meanwhile (409). */
export async function cancelPayment(paymentId: number): Promise<MpPayment> {
  try {
    const res = await apiClient.post<{ data: MpPayment }>(`/api/payments/${paymentId}/cancel`);
    return res.data.data;
  } catch (err) {
    const approved = (err as { response?: { status?: number; data?: { data?: MpPayment } } })
      ?.response;
    if (approved?.status === 409 && errorCode(err) === 'PAYMENT_ALREADY_APPROVED' && approved.data?.data) {
      return approved.data.data;
    }
    throw err;
  }
}

export async function chargeOpenOrder(
  orderId: number,
  paymentMethod: ManualChargeMethod,
  cashReceived?: number,
): Promise<void> {
  await apiClient.post(`/api/orders/${orderId}/charge`, {
    paymentMethod,
    ...(paymentMethod === 'cash' && cashReceived !== undefined ? { cashReceived } : {}),
  });
}
