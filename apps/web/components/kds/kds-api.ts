import type { CajaTrackingBoard, KdsBoard, ProductStation } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export async function fetchKdsBoard(station: ProductStation): Promise<KdsBoard> {
  const res = await apiClient.get<{ data: KdsBoard }>('/api/kds', { params: { station } });
  return res.data.data;
}

export async function fetchCajaTracking(cashShiftId?: number): Promise<CajaTrackingBoard> {
  const res = await apiClient.get<{ data: CajaTrackingBoard }>('/api/kds/tracking', {
    params: cashShiftId ? { cashShiftId } : undefined,
  });
  return res.data.data;
}

export async function markItemReady(itemId: number): Promise<void> {
  await apiClient.post(`/api/kds/items/${itemId}/ready`);
}

export async function markOrderReady(orderId: number, station: ProductStation): Promise<void> {
  await apiClient.post(`/api/kds/orders/${orderId}/ready`, {}, { params: { station } });
}

export async function markItemPickedUp(itemId: number): Promise<void> {
  await apiClient.post(`/api/kds/items/${itemId}/pickup`);
}

export async function markOrderPickedUp(orderId: number): Promise<void> {
  await apiClient.post(`/api/kds/orders/${orderId}/pickup`, {});
}

export async function markItemDelivered(itemId: number): Promise<void> {
  await apiClient.post(`/api/kds/items/${itemId}/delivered`);
}

export async function markOrderDelivered(orderId: number): Promise<void> {
  await apiClient.post(`/api/kds/orders/${orderId}/delivered`, {});
}

export const STATION_TITLES: Record<ProductStation, string> = { bar: 'Barra', kitchen: 'Cocina' };
