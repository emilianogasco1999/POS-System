import { PREP_STATUS_LABELS, type PaperWidthMm, type PrepStatus, type SplitPersonInput, type TableMap, type WaiterAlert } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export interface TableOrderItem {
  id: number;
  productNameSnapshot: string;
  unitPrice?: string | number;
  quantity: number;
  subtotal: string | number;
  note: string | null;
  station: 'bar' | 'kitchen';
  prepStatus: PrepStatus;
  sentAt: string;
  readyAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  pickedUpBy?: { id: number; name: string } | null;
  deliveredBy?: { id: number; name: string } | null;
}

export interface TableOrderSplitItem {
  orderItemId: number;
  quantity: number;
  shareDen?: number;
}

export interface TableOrderSplit {
  id: number;
  partNumber: number;
  label?: string | null;
  amount: string | number;
  status: 'pending' | 'paid';
  paymentMethod: 'cash' | 'transfer' | 'card' | 'qr' | 'mp_qr' | null;
  paidAt: string | null;
  items?: TableOrderSplitItem[];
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
  /** Equal parts of a split bill; empty when the bill is not split. */
  splits: TableOrderSplit[];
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

/** Items this waiter loaded that are ready to take to the table. The browser revalidates it with the API's ETag. */
export async function fetchWaiterAlerts(): Promise<WaiterAlert[]> {
  const res = await apiClient.get<{ data: { alerts: WaiterAlert[] } }>('/api/tables/alerts');
  return res.data.data.alerts;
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

/** The waiter confirms the order: every unsent item reaches the kitchen/bar. */
export async function sendOrder(orderId: number): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>(`/api/tables/orders/${orderId}/send`);
  return res.data.data;
}

/** Changes the quantity of an unsent item. */
export async function updateDraftQuantity(orderId: number, itemId: number, quantity: number): Promise<TableOrder> {
  const res = await apiClient.patch<{ data: TableOrder }>(`/api/tables/orders/${orderId}/items/${itemId}`, { quantity });
  return res.data.data;
}

/** Removes an unsent item; null when it was the last one and the empty order (and its table) was released. */
export async function removeDraftItem(orderId: number, itemId: number): Promise<TableOrder | null> {
  const res = await apiClient.delete<{ data: TableOrder | null }>(`/api/tables/orders/${orderId}/items/${itemId}`);
  return res.data.data;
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

export async function voidTableOrder(
  orderId: number,
  body: { reason?: string; authorization?: { profileId: number; pin: string } },
): Promise<void> {
  await apiClient.post(`/api/orders/${orderId}/void`, body);
}

export interface MoveItemsBody {
  targetTableId?: number;
  targetOrderId?: number;
  items: Array<{ itemId: number; quantity: number }>;
}

/** Resolves to true when every item left the source, which deleted the empty order and freed its table. */
export async function moveItems(orderId: number, body: MoveItemsBody): Promise<boolean> {
  const res = await apiClient.post<{ data: { source: TableOrder | null } }>(`/api/tables/orders/${orderId}/move`, body);
  return res.data.data.source === null;
}

export async function splitOrder(orderId: number, parts: number): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>(`/api/tables/orders/${orderId}/split`, { parts });
  return res.data.data;
}

export async function splitOrderByPerson(orderId: number, people: SplitPersonInput[]): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>(`/api/tables/orders/${orderId}/split`, {
    mode: 'by_person',
    people,
  });
  return res.data.data;
}

export async function undoSplit(orderId: number): Promise<TableOrder> {
  const res = await apiClient.delete<{ data: TableOrder }>(`/api/tables/orders/${orderId}/split`);
  return res.data.data;
}

export async function chargeSplitPart(
  orderId: number,
  partNumber: number,
  body: { cashRegisterId: number; paymentMethod: 'cash' | 'transfer' | 'card' | 'qr'; cashReceived?: number },
): Promise<TableOrder> {
  const res = await apiClient.post<{ data: TableOrder }>(
    `/api/tables/orders/${orderId}/splits/${partNumber}/charge`,
    body,
  );
  return res.data.data;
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

export const PREP_LABELS: Record<PrepStatus, string> = PREP_STATUS_LABELS;

/** Records that a pre-account ticket is about to be printed; the print only goes ahead when this succeeds. */
export async function recordPreAccountPrint(
  orderId: number,
  body: { paperWidthMm: PaperWidthMm; partNumber?: number },
): Promise<void> {
  await apiClient.post(`/api/tables/orders/${orderId}/pre-account-prints`, body);
}
