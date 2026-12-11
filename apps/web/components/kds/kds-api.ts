import type { KdsBoard, ProductStation } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export async function fetchKdsBoard(station: ProductStation): Promise<KdsBoard> {
  const res = await apiClient.get<{ data: KdsBoard }>('/api/kds', { params: { station } });
  return res.data.data;
}

export async function markItemReady(itemId: number): Promise<void> {
  await apiClient.post(`/api/kds/items/${itemId}/ready`);
}

export async function markOrderReady(orderId: number, station: ProductStation): Promise<void> {
  await apiClient.post(`/api/kds/orders/${orderId}/ready`, null, { params: { station } });
}

export async function markItemDelivered(itemId: number): Promise<void> {
  await apiClient.post(`/api/kds/items/${itemId}/delivered`);
}

export const STATION_TITLES: Record<ProductStation, string> = { bar: 'Barra', kitchen: 'Cocina' };
