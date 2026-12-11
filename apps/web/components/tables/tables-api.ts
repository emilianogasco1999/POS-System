import type { PrepStatus, TableMap } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export interface TableOrderItem {
  id: number;
  productNameSnapshot: string;
  quantity: number;
  subtotal: string | number;
  note: string | null;
  station: 'bar' | 'kitchen';
  prepStatus: PrepStatus;
  sentAt: string;
}

export interface TableOrder {
  id: number;
  ticketNumber: number;
  status: 'open' | 'pending' | 'paid' | 'cancelled';
  totalAmount: string | number;
  accountName: string | null;
  createdAt: string;
  table: { id: number; name: string; area: string | null } | null;
  cashRegister: { id: number; name: string } | null;
  items: TableOrderItem[];
}

export interface OrderItemInput {
  productId: number;
  quantity: number;
  note?: string;
}

export async function fetchTableMap(): Promise<TableMap> {
  const res = await apiClient.get<{ data: TableMap }>('/api/tables');
  return res.data.data;
}

export async function fetchTableOrder(orderId: number): Promise<TableOrder> {
  const res = await apiClient.get<{ data: TableOrder }>(`/api/tables/orders/${orderId}`);
  return res.data.data;
}

export async function openTable(tableId: number, items: OrderItemInput[] = []): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>(`/api/tables/${tableId}/open`, { items });
  return res.data.data;
}

export async function openAccount(accountName: string, items: OrderItemInput[] = []): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>('/api/tables/accounts', { accountName, items });
  return res.data.data;
}

export async function addItems(orderId: number, items: OrderItemInput[]): Promise<void> {
  await apiClient.post(`/api/orders/${orderId}/items`, { items });
}

export async function assignRegister(orderId: number, cashRegisterId: number): Promise<void> {
  await apiClient.post(`/api/tables/orders/${orderId}/assign-register`, { cashRegisterId });
}

export async function chargeTable(
  orderId: number,
  body: { cashRegisterId: number; paymentMethod: 'cash' | 'transfer' | 'card' | 'qr'; cashReceived?: number },
): Promise<void> {
  await apiClient.post(`/api/tables/orders/${orderId}/charge`, body);
}

export interface TableConfig {
  id: number;
  name: string;
  area: string | null;
  sortOrder: number;
  isActive: boolean;
  status: 'free' | 'occupied';
}

/** Minutes elapsed since an ISO date, never negative. */
export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

export const PREP_LABELS: Record<PrepStatus, string> = {
  pending: 'Pendiente',
  ready: 'Listo para llevar',
  delivered: 'Entregado',
};
