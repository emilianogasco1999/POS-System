'use client';

import { useCallback, useEffect, useState } from 'react';
import { Lock, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { DifferenceBadge } from '@/components/cash-shifts/difference-badge';
import { ShiftDetailDialog, formatDateTime } from '@/components/cash-shifts/shift-detail-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';
import { fetchClosedShifts, type ClosedShiftRow } from '@/core/api/cash-shifts';
import { formatARS, hasPermission, usePosStore } from '@/core/store/pos.store';

const BUSINESS_TZ = 'America/Argentina/Buenos_Aires';
const CUTOFF_HOUR = 6;
const DEFAULT_RANGE_DAYS = 14;

/** Business day (YYYY-MM-DD) shifted by `offsetDays`; the day runs from 06:00 to 06:00, Argentina time. */
function businessDay(offsetDays = 0): string {
  const shifted = new Date(Date.now() - CUTOFF_HOUR * 3_600_000 + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(shifted);
}

export default function CashShiftsPage() {
  const { profile } = usePosStore();
  const canView = hasPermission(profile, 'cash.view_expected') || hasPermission(profile, 'cash.close');

  const [from, setFrom] = useState(() => businessDay(-(DEFAULT_RANGE_DAYS - 1)));
  const [to, setTo] = useState(() => businessDay());
  const [registerId, setRegisterId] = useState('');
  const [registers, setRegisters] = useState<Array<{ id: number; name: string }>>([]);
  const [rows, setRows] = useState<ClosedShiftRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<ClosedShiftRow | null>(null);

  useEffect(() => {
    if (!canView) return;
    apiClient
      .get<{ data: Array<{ id: number; name: string }> }>('/api/cash-registers')
      .then((res) => setRegisters(res.data.data))
      .catch(() => undefined);
  }, [canView]);

  const load = useCallback(async () => {
    if (!canView || !from || !to) return;
    setLoading(true);
    try {
      setRows(await fetchClosedShifts({ from, to, cashRegisterId: registerId ? Number(registerId) : undefined }));
    } catch {
      toast.error('No se pudieron cargar los turnos');
    } finally {
      setLoading(false);
    }
  }, [canView, from, to, registerId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PosShell title="Turnos">
      <div className="mx-auto max-w-6xl space-y-5 p-4 lg:p-6">
        {!canView ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center">
            <Lock className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-semibold">Sin permiso para ver los turnos</p>
            <p className="text-xs text-muted-foreground">
              Tu rol actual no puede ver el historial de turnos cerrados.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="shifts-from" className="text-xs">Desde</Label>
                <Input id="shifts-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40 rounded-xl text-xs" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="shifts-to" className="text-xs">Hasta</Label>
                <Input id="shifts-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9 w-40 rounded-xl text-xs" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="shifts-register" className="text-xs">Caja</Label>
                <select
                  id="shifts-register"
                  value={registerId}
                  onChange={(e) => setRegisterId(e.target.value)}
                  className="flex h-9 w-44 rounded-xl border border-input bg-background px-3 text-xs"
                >
                  <option value="">Todas</option>
                  {registers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {rows === null ? (
              <p className="py-10 text-center text-sm text-muted-foreground">{loading ? 'Cargando…' : ''}</p>
            ) : rows.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-8 text-center">
                <Receipt className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">No hay turnos cerrados en este período</p>
                <p className="text-xs text-muted-foreground">Probá ampliando las fechas o cambiando la caja.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border bg-card" tabIndex={0} role="region" aria-label="Turnos cerrados">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/50 text-xs font-semibold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Turno</th>
                      <th className="px-4 py-2.5">Abrió / Cerró</th>
                      <th className="px-4 py-2.5">Apertura</th>
                      <th className="px-4 py-2.5">Cierre</th>
                      <th className="px-4 py-2.5 text-right">Esperado</th>
                      <th className="px-4 py-2.5 text-right">Declarado</th>
                      <th className="px-4 py-2.5">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((row) => (
                      <tr key={row.id} className="cursor-pointer hover:bg-secondary/40">
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => setSelected(row)}
                            className="text-left font-semibold underline-offset-2 hover:underline focus-visible:underline"
                          >
                            #{row.id} · {row.cashRegisterName}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {row.openedBy.name} / {row.closedBy?.name ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-xs">{formatDateTime(row.openedAt)}</td>
                        <td className="px-4 py-2.5 text-xs">{formatDateTime(row.closedAt)}</td>
                        <td className="px-4 py-2.5 text-right">{formatARS(row.expected)}</td>
                        <td className="px-4 py-2.5 text-right">{formatARS(row.declared)}</td>
                        <td className="px-4 py-2.5"><DifferenceBadge difference={row.difference} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      <ShiftDetailDialog shift={selected} onClose={() => setSelected(null)} />
    </PosShell>
  );
}
