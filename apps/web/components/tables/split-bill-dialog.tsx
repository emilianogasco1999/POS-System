'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
import { errorText, type ManualChargeMethod } from '@/core/api/payments';
import { formatARS } from '@/core/store/pos.store';
import { chargeSplitPart, splitOrder, undoSplit, type TableOrder } from './tables-api';

const METHODS: Array<{ id: ManualChargeMethod; label: string }> = [
  { id: 'cash', label: 'Efectivo' },
  { id: 'transfer', label: 'Transferencia' },
  { id: 'card', label: 'Tarjeta' },
  { id: 'qr', label: 'Pago QR' },
];

const METHOD_LABEL: Record<string, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  qr: 'Pago QR',
  mp_qr: 'QR Mercado Pago',
};

/** Same rule as the API: floor to cents, the last part absorbs the remainder. */
function previewAmounts(total: number, parts: number): number[] {
  const totalCents = Math.round(total * 100);
  const base = Math.floor(totalCents / parts);
  return Array.from({ length: parts }, (_, i) => (i === parts - 1 ? totalCents - base * (parts - 1) : base) / 100);
}

interface SplitBillDialogProps {
  order: TableOrder;
  open: boolean;
  canCharge: boolean;
  onClose: () => void;
  /** The order changed: use the returned one. `paid` means the last part was charged. */
  onOrderChange: (order: TableOrder) => void;
}

/** Split the bill in equal parts, then charge each part with its own method. */
export function SplitBillDialog({ order, open, canCharge, onClose, onOrderChange }: SplitBillDialogProps) {
  const total = Number(order.totalAmount);
  const [parts, setParts] = useState('2');
  const [busy, setBusy] = useState(false);

  const [chargingPart, setChargingPart] = useState<number | null>(null);
  const [registers, setRegisters] = useState<Array<{ id: number; name: string }>>([]);
  const [registerId, setRegisterId] = useState<number | null>(null);
  const [method, setMethod] = useState<ManualChargeMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');

  const count = Number.parseInt(parts, 10);
  const validCount = Number.isInteger(count) && count >= 2 && count <= 20;
  const preview = validCount ? previewAmounts(total, count) : [];
  const hasSplit = order.splits.length > 0;
  const anyPaid = order.splits.some((s) => s.status === 'paid');

  const run = async (action: () => Promise<TableOrder>, failure: string) => {
    setBusy(true);
    try {
      onOrderChange(await action());
    } catch (err) {
      toast.error(errorText(err, failure));
    } finally {
      setBusy(false);
    }
  };

  const startCharge = async (partNumber: number) => {
    try {
      const res = await apiClient.get<{ data: Array<{ cashRegister: { id: number; name: string } }> }>(
        '/api/cash-shifts/open',
      );
      const open = res.data.data.map((s) => s.cashRegister);
      if (open.length === 0) {
        toast.error('Abrí un turno de caja para poder cobrar');
        return;
      }
      setRegisters(open);
      setRegisterId(open[0]!.id);
      setMethod('cash');
      setCashReceived('');
      setChargingPart(partNumber);
    } catch (err) {
      toast.error(errorText(err, 'No se pudieron cargar las cajas'));
    }
  };

  const confirmCharge = async (partNumber: number, amount: number) => {
    if (registerId === null) return;
    const received = Number.parseFloat(cashReceived);
    if (method === 'cash' && cashReceived.trim() !== '' && !(received >= amount)) {
      toast.error('El efectivo recibido no cubre la parte');
      return;
    }
    setBusy(true);
    try {
      const updated = await chargeSplitPart(order.id, partNumber, {
        cashRegisterId: registerId,
        paymentMethod: method,
        ...(method === 'cash' && cashReceived.trim() !== '' ? { cashReceived: received } : {}),
      });
      setChargingPart(null);
      toast.success(updated.status === 'paid' ? 'Cuenta cobrada' : `Parte ${partNumber} cobrada`);
      onOrderChange(updated);
    } catch (err) {
      toast.error(errorText(err, 'No se pudo cobrar la parte'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Dividir cuenta"
      description={`Total ${formatARS(total)}`}
      className="sm:max-w-md"
    >
      <div className="space-y-4">
        {!hasSplit ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="split-parts">Cantidad de partes iguales (2 a 20)</Label>
              <Input
                id="split-parts"
                type="number"
                min={2}
                max={20}
                value={parts}
                onChange={(e) => setParts(e.target.value)}
              />
            </div>
            {validCount && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm" aria-label="Importes de las partes">
                {preview.map((amount, i) => (
                  <li key={i} className="flex justify-between rounded-lg bg-secondary px-3 py-1.5">
                    <span>Parte {i + 1}</span>
                    <span className="font-semibold">{formatARS(amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                disabled={busy || !validCount || total <= 0}
                onClick={() => void run(() => splitOrder(order.id, count), 'No se pudo dividir la cuenta')}
              >
                Dividir en {validCount ? count : '…'} partes
              </Button>
            </div>
          </>
        ) : (
          <>
            <ul className="max-h-80 space-y-2 overflow-y-auto" aria-label="Partes de la cuenta">
              {order.splits.map((part) => {
                const amount = Number(part.amount);
                const paid = part.status === 'paid';
                return (
                  <li key={part.id} className="rounded-xl border border-border p-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">Parte {part.partNumber}</span>
                      <span className="font-semibold">{formatARS(amount)}</span>
                      {paid ? (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary-ink">
                          Cobrada · {part.paymentMethod ? (METHOD_LABEL[part.paymentMethod] ?? part.paymentMethod) : ''}
                        </span>
                      ) : (
                        canCharge && (
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => void startCharge(part.partNumber)}
                            aria-label={`Cobrar parte ${part.partNumber}`}
                          >
                            Cobrar
                          </Button>
                        )
                      )}
                    </div>
                    {!paid && chargingPart === part.partNumber && (
                      <div className="mt-3 space-y-3 border-t border-border pt-3">
                        <div className="space-y-1">
                          <Label>Caja (con turno abierto)</Label>
                          {registers.map((r) => (
                            <label key={r.id} className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name={`split-register-${part.partNumber}`}
                                checked={registerId === r.id}
                                onChange={() => setRegisterId(r.id)}
                              />
                              {r.name}
                            </label>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {METHODS.map((m) => (
                            <Button
                              key={m.id}
                              type="button"
                              size="sm"
                              variant={method === m.id ? 'default' : 'outline'}
                              onClick={() => setMethod(m.id)}
                            >
                              {m.label}
                            </Button>
                          ))}
                        </div>
                        {method === 'cash' && (
                          <div className="space-y-1">
                            <Label htmlFor={`split-cash-${part.partNumber}`}>Efectivo recibido (ARS)</Label>
                            <Input
                              id={`split-cash-${part.partNumber}`}
                              type="number"
                              min={0}
                              value={cashReceived}
                              onChange={(e) => setCashReceived(e.target.value)}
                            />
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setChargingPart(null)}>
                            Cancelar
                          </Button>
                          <Button
                            size="sm"
                            disabled={busy || registerId === null}
                            onClick={() => void confirmCharge(part.partNumber, amount)}
                          >
                            Confirmar cobro
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">
              Cada parte se cobra con efectivo, transferencia, tarjeta o pago QR. El QR de Mercado Pago no está
              disponible para cobros por parte.
            </p>
            <div className="flex justify-between gap-2">
              {!anyPaid ? (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run(() => undoSplit(order.id), 'No se pudo deshacer la división')}
                >
                  Deshacer división
                </Button>
              ) : (
                <span />
              )}
              <Button variant="outline" onClick={onClose}>
                Cerrar
              </Button>
            </div>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
