import type { OrderOrigin, PaymentMethod, PrepStatus } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export interface ShiftRow {
  id: number;
  /** Per-tenant number shown as "Turno #N". */
  shiftNumber: number;
  cashRegisterId: number;
  cashRegisterName: string;
  status: 'open' | 'closed';
  openedBy: { id: number; name: string };
  closedBy: { id: number; name: string } | null;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  /** null while the shift is open: there is no arqueo yet. */
  expected: number | null;
  declared: number | null;
  difference: number | null;
  ordersCount: number;
  /** null for an open shift when the operator may not see cash (blind counting). */
  salesTotal: number | null;
}

export interface ShiftOrder {
  id: number;
  ticketNumber: number;
  status: 'open' | 'pending' | 'paid' | 'cancelled';
  channel: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  createdAt: string;
  createdBy: { id: number; name: string } | null;
  origin: OrderOrigin;
  tableName: string | null;
  tableArea: string | null;
  accountName: string | null;
  customerName?: string | null;
  items: Array<{
    id: number;
    productName: string;
    quantity: number;
    subtotal: number;
    note: string | null;
    prepStatus?: PrepStatus;
    pickedUpBy?: { id: number; name: string } | null;
    deliveredBy?: { id: number; name: string } | null;
  }>;
  splits: Array<{ partNumber: number; amount: number; status: 'pending' | 'paid'; paymentMethod: PaymentMethod | null }>;
}

export interface ClosedShiftDetail {
  id: number;
  shiftNumber: number;
  cashRegister: { id: number; name: string };
  status: 'open' | 'closed';
  openingCash: number;
  /** true (and the cash figures null) when an open shift is counted blind. */
  blindCount?: boolean;
  cashSales: number | null;
  movementsIn: number | null;
  movementsOut: number | null;
  expectedCash: number | null;
  declaredCash: number | null;
  cashDifference: number | null;
  notes?: string | null;
  openedAt: string;
  closedAt: string | null;
  openedBy: { id: number; name: string };
  closedBy: { id: number; name: string } | null;
  ordersCount?: number;
  salesByMethod: Partial<Record<PaymentMethod, number>>;
  movements?: Array<{
    id: number;
    type: 'in' | 'out';
    amount: number;
    reason: string;
    createdAt: string;
    createdBy: { id: number; name: string };
  }>;
}

/** Shifts of the range; `all` also brings the ones still running. */
export async function fetchShifts(filters: {
  status: 'all' | 'closed';
  from: string;
  to: string;
  cashRegisterId?: number;
}): Promise<ShiftRow[]> {
  const params = new URLSearchParams({ status: filters.status, from: filters.from, to: filters.to });
  if (filters.cashRegisterId) params.set('cashRegisterId', String(filters.cashRegisterId));
  const res = await apiClient.get<{ data: ShiftRow[] }>(`/api/cash-shifts?${params}`);
  return res.data.data;
}

export interface ShiftOrders {
  cashHidden: boolean;
  /** true when the shift has more orders than the list returns (the oldest are cut). */
  truncated: boolean;
  /** Paid sales per origin over the whole shift, in display order (only origins that sold). */
  byOrigin: Array<{ origin: OrderOrigin; ordersCount: number; total: number }>;
  orders: ShiftOrder[];
}

export async function fetchShiftOrders(id: number): Promise<ShiftOrders> {
  const res = await apiClient.get<{ data: ShiftOrders }>(
    `/api/cash-shifts/${id}/orders`,
  );
  return res.data.data;
}

export async function fetchShiftDetail(id: number): Promise<ClosedShiftDetail> {
  const res = await apiClient.get<{ data: ClosedShiftDetail }>(`/api/cash-shifts/${id}/summary`);
  return res.data.data;
}
