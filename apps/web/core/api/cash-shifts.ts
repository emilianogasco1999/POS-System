import type { PaymentMethod } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';

export interface ClosedShiftRow {
  id: number;
  cashRegisterId: number;
  cashRegisterName: string;
  openedBy: { id: number; name: string };
  closedBy: { id: number; name: string } | null;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expected: number;
  declared: number;
  difference: number;
}

export interface ClosedShiftDetail {
  id: number;
  cashRegister: { id: number; name: string };
  status: 'open' | 'closed';
  openingCash: number;
  cashSales: number;
  movementsIn: number;
  movementsOut: number;
  expectedCash: number;
  declaredCash: number | null;
  cashDifference: number | null;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
  openedBy: { id: number; name: string };
  closedBy: { id: number; name: string } | null;
  ordersCount: number;
  salesByMethod: Partial<Record<PaymentMethod, number>>;
  movements: Array<{
    id: number;
    type: 'in' | 'out';
    amount: number;
    reason: string;
    createdAt: string;
    createdBy: { id: number; name: string };
  }>;
}

export async function fetchClosedShifts(filters: {
  from: string;
  to: string;
  cashRegisterId?: number;
}): Promise<ClosedShiftRow[]> {
  const params = new URLSearchParams({ status: 'closed', from: filters.from, to: filters.to });
  if (filters.cashRegisterId) params.set('cashRegisterId', String(filters.cashRegisterId));
  const res = await apiClient.get<{ data: ClosedShiftRow[] }>(`/api/cash-shifts?${params}`);
  return res.data.data;
}

export async function fetchShiftDetail(id: number): Promise<ClosedShiftDetail> {
  const res = await apiClient.get<{ data: ClosedShiftDetail }>(`/api/cash-shifts/${id}/summary`);
  return res.data.data;
}
