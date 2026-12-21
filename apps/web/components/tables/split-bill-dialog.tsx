'use client';

import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, Share2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import type { SplitPersonInput } from '@tano/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
import { errorText, type ManualChargeMethod } from '@/core/api/payments';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';
import { PaperWidthToggle } from './receipt-print';
import {
  chargeSplitPart,
  splitOrder,
  splitOrderByPerson,
  undoSplit,
  type TableOrder,
  type TableOrderItem,
} from './tables-api';

type SplitMode = 'equal' | 'by_person';

interface Fraction {
  num: number;
  den: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function normFrac(num: number, den: number): Fraction {
  if (num <= 0 || den <= 0) return { num: 0, den: 1 };
  const g = gcd(num, den);
  return { num: num / g, den: den / g };
}

function addFrac(a: Fraction, b: Fraction): Fraction {
  return normFrac(a.num * b.den + b.num * a.den, a.den * b.den);
}

function subFrac(a: Fraction, b: Fraction): Fraction {
  return normFrac(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function formatFrac(num: number, den: number): string {
  if (den <= 1) return `${num}x`;
  return `${num}/${den}`;
}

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

function itemUnitPrice(item: TableOrderItem): number {
  if (item.unitPrice !== undefined) return Number(item.unitPrice);
  return item.quantity > 0 ? Number(item.subtotal) / item.quantity : 0;
}

interface SplitBillDialogProps {
  order: TableOrder;
  open: boolean;
  canCharge: boolean;
  onClose: () => void;
  /** The order changed: use the returned one. `paid` means the last part was charged. */
  onOrderChange: (order: TableOrder) => void;
  /** Print the pre-account of one part (the parent records and prints it). */
  onPrintPart?: (partNumber: number) => void;
  /** A part was charged: the parent shows its ticket. Called before `onOrderChange`. */
  onPartCharged?: (info: {
    partNumber: number;
    method: ManualChargeMethod;
    cashReceived?: number;
    updated: TableOrder;
  }) => void;
}

/** Split the bill in equal parts or by person (assigning specific items or shared fractions), then charge each part. */
export function SplitBillDialog({
  order,
  open,
  canCharge,
  onClose,
  onOrderChange,
  onPrintPart,
  onPartCharged,
}: SplitBillDialogProps) {
  const total = Number(order.totalAmount);
  const [mode, setMode] = useState<SplitMode>('equal');
  const [parts, setParts] = useState('2');
  const [peopleCount, setPeopleCount] = useState(2);
  const [activePerson, setActivePerson] = useState(0);
  /** Map: personIndex -> { [orderItemId]: Fraction } */
  const [assignments, setAssignments] = useState<Record<number, Record<number, Fraction>>>({});
  /** Item currently showing the inline "Compartir entre personas" picker. */
  const [sharingItemId, setSharingItemId] = useState<number | null>(null);
  const [shareParticipants, setShareParticipants] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const [chargingPart, setChargingPart] = useState<number | null>(null);
  const [registers, setRegisters] = useState<Array<{ id: number; name: string }>>([]);
  const [registerId, setRegisterId] = useState<number | null>(null);
  const [method, setMethod] = useState<ManualChargeMethod>('cash');
  const [cashReceived, setCashReceived] = useState('');

  useEffect(() => {
    if (!open) {
      setChargingPart(null);
      setSharingItemId(null);
      return;
    }
    setAssignments({});
    setActivePerson(0);
    setPeopleCount(2);
    setSharingItemId(null);
    setChargingPart(null);
  }, [open, order.id]);

  const count = Number.parseInt(parts, 10);
  const validCount = Number.isInteger(count) && count >= 2 && count <= 20;
  const preview = validCount ? previewAmounts(total, count) : [];
  const hasSplit = order.splits.length > 0;
  const anyPaid = order.splits.some((s) => s.status === 'paid');

  const itemById = useMemo(() => new Map(order.items.map((it) => [it.id, it])), [order.items]);

  // Compute assigned fractions per item and subtotals per person.
  const personStats = useMemo(() => {
    const assignedPerItem = new Map<number, Fraction>();
    const personCents = Array.from({ length: peopleCount }, () => 0);
    const hasAnyItem = Array.from({ length: peopleCount }, () => false);

    for (const item of order.items) {
      let itemAssigned: Fraction = { num: 0, den: 1 };
      const owners: Array<{ pIdx: number; frac: Fraction }> = [];
      for (let pIdx = 0; pIdx < peopleCount; pIdx++) {
        const frac = assignments[pIdx]?.[item.id];
        if (!frac || frac.num <= 0) continue;
        itemAssigned = addFrac(itemAssigned, frac);
        owners.push({ pIdx, frac });
        hasAnyItem[pIdx] = true;
      }
      assignedPerItem.set(item.id, itemAssigned);

      // Allocate cents proportionally using the same floor + remainder rule as the backend.
      const totalItemCents = Math.round(Number(item.subtotal) * 100);
      const fullyAssigned = itemAssigned.num === item.quantity * itemAssigned.den;
      let distributed = 0;
      for (let i = 0; i < owners.length; i++) {
        const { pIdx, frac } = owners[i]!;
        const isLastAndFull = fullyAssigned && i === owners.length - 1;
        const share = isLastAndFull
          ? totalItemCents - distributed
          : Math.floor((totalItemCents * frac.num) / (item.quantity * frac.den));
        distributed += share;
        personCents[pIdx] = (personCents[pIdx] ?? 0) + share;
      }
    }

    let unassignedItemsCount = 0;
    for (const item of order.items) {
      const assigned = assignedPerItem.get(item.id) ?? { num: 0, den: 1 };
      if (assigned.num < item.quantity * assigned.den) unassignedItemsCount += 1;
    }

    return {
      assignedPerItem,
      subtotals: personCents.map((c) => c / 100),
      unassignedItemsCount,
      everyPersonHasItem: hasAnyItem.every(Boolean),
    };
  }, [assignments, order.items, peopleCount]);

  const updatePeopleCount = (next: number) => {
    const clamped = Math.max(2, Math.min(20, next));
    setPeopleCount(clamped);
    if (activePerson >= clamped) setActivePerson(clamped - 1);
    setShareParticipants((prev) => prev.filter((p) => p < clamped));
    setAssignments((prev) => {
      const filtered: Record<number, Record<number, Fraction>> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (Number(k) < clamped) filtered[Number(k)] = v;
      }
      return filtered;
    });
  };

  const adjustItemForPerson = (personIdx: number, itemId: number, delta: number) => {
    const item = itemById.get(itemId);
    if (!item) return;
    const assigned = personStats.assignedPerItem.get(itemId) ?? { num: 0, den: 1 };
    const remaining = subFrac({ num: item.quantity, den: 1 }, assigned);
    const current = assignments[personIdx]?.[itemId] ?? { num: 0, den: 1 };

    let next: Fraction;
    if (delta > 0) {
      if (remaining.num <= 0) return;
      const step: Fraction = remaining.num >= remaining.den ? { num: 1, den: 1 } : remaining;
      next = addFrac(current, step);
    } else {
      if (current.num <= 0) return;
      next = current.num >= current.den ? subFrac(current, { num: 1, den: 1 }) : { num: 0, den: 1 };
    }

    setAssignments((prev) => {
      const personMap = { ...(prev[personIdx] ?? {}) };
      if (next.num <= 0) delete personMap[itemId];
      else personMap[itemId] = next;
      return { ...prev, [personIdx]: personMap };
    });
  };

  const assignRemainingToActive = (itemId: number) => {
    const item = itemById.get(itemId);
    if (!item) return;
    const assigned = personStats.assignedPerItem.get(itemId) ?? { num: 0, den: 1 };
    const remaining = subFrac({ num: item.quantity, den: 1 }, assigned);
    if (remaining.num <= 0) return;

    setAssignments((prev) => {
      const personMap = { ...(prev[activePerson] ?? {}) };
      const current = personMap[itemId] ?? { num: 0, den: 1 };
      personMap[itemId] = addFrac(current, remaining);
      return { ...prev, [activePerson]: personMap };
    });
  };

  const clearItemForPerson = (personIdx: number, itemId: number) => {
    setAssignments((prev) => {
      const personMap = { ...(prev[personIdx] ?? {}) };
      delete personMap[itemId];
      return { ...prev, [personIdx]: personMap };
    });
  };

  const openSharePicker = (itemId: number) => {
    if (sharingItemId === itemId) {
      setSharingItemId(null);
      return;
    }
    setSharingItemId(itemId);
    // Default to all people when there are 2 people, or active person otherwise for quick selection.
    setShareParticipants(peopleCount === 2 ? [0, 1] : [activePerson]);
  };

  const toggleShareParticipant = (pIdx: number) => {
    setShareParticipants((prev) => (prev.includes(pIdx) ? prev.filter((p) => p !== pIdx) : [...prev, pIdx]));
  };

  const applyShare = (itemId: number, participants: number[]) => {
    const item = itemById.get(itemId);
    if (!item || participants.length < 2) return;
    const assigned = personStats.assignedPerItem.get(itemId) ?? { num: 0, den: 1 };
    const remaining = subFrac({ num: item.quantity, den: 1 }, assigned);
    if (remaining.num <= 0) return;

    const each = normFrac(remaining.num, remaining.den * participants.length);
    setAssignments((prev) => {
      const next = { ...prev };
      for (const pIdx of participants) {
        const personMap = { ...(next[pIdx] ?? {}) };
        const current = personMap[itemId] ?? { num: 0, den: 1 };
        personMap[itemId] = addFrac(current, each);
        next[pIdx] = personMap;
      }
      return next;
    });
    setSharingItemId(null);
  };

  const submitByPerson = async () => {
    if (personStats.unassignedItemsCount > 0 || !personStats.everyPersonHasItem) return;
    const people: SplitPersonInput[] = Array.from({ length: peopleCount }, (_, pIdx) => ({
      label: `Persona ${pIdx + 1}`,
      items: Object.entries(assignments[pIdx] ?? {})
        .filter(([, frac]) => frac.num > 0)
        .map(([itemId, frac]) => ({
          itemId: Number(itemId),
          quantity: frac.num,
          shareDen: frac.den,
        })),
    }));
    await run(() => splitOrderByPerson(order.id, people), 'No se pudo dividir la cuenta por persona');
  };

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
      const openRegisters = res.data.data.map((s) => s.cashRegister);
      if (openRegisters.length === 0) {
        toast.error('Abrí un turno de caja para poder cobrar');
        return;
      }
      setRegisters(openRegisters);
      setRegisterId(openRegisters[0]!.id);
      setMethod('cash');
      setCashReceived('');
      setChargingPart(partNumber);
    } catch (err) {
      toast.error(errorText(err, 'No se pudieron cargar las cajas'));
    }
  };

  const confirmCharge = async (partNumber: number, label: string, amount: number) => {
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
      toast.success(updated.status === 'paid' ? 'Cuenta cobrada' : `${label} cobrada`);
      onPartCharged?.({
        partNumber,
        method,
        ...(method === 'cash' && cashReceived.trim() !== '' ? { cashReceived: received } : {}),
        updated,
      });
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
      className={cn(!hasSplit && mode === 'by_person' ? 'sm:max-w-xl' : 'sm:max-w-md')}
    >
      <div className="space-y-4">
        {!hasSplit ? (
          <>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-1" role="tablist" aria-label="Modo de división">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'equal'}
                onClick={() => setMode('equal')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  mode === 'equal' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                En partes iguales
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'by_person'}
                onClick={() => setMode('by_person')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  mode === 'by_person'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Por persona / por ítem
              </button>
            </div>

            {mode === 'equal' ? (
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <Label htmlFor="split-people-count">Personas en la mesa</Label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      disabled={peopleCount <= 2}
                      onClick={() => updatePeopleCount(peopleCount - 1)}
                      aria-label="Menos personas"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <Input
                      id="split-people-count"
                      type="number"
                      min={2}
                      max={20}
                      value={peopleCount}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        if (Number.isInteger(parsed)) updatePeopleCount(parsed);
                      }}
                      className="h-8 w-16 text-center"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      disabled={peopleCount >= 20}
                      onClick={() => updatePeopleCount(peopleCount + 1)}
                      aria-label="Más personas"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5" aria-label="Seleccionar persona">
                  {Array.from({ length: peopleCount }, (_, pIdx) => {
                    const selected = activePerson === pIdx;
                    const subtotal = personStats.subtotals[pIdx] ?? 0;
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => setActivePerson(pIdx)}
                        className={cn(
                          'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background hover:bg-secondary',
                        )}
                      >
                        <span>Persona {pIdx + 1}</span>
                        <span className={cn('font-semibold', selected ? 'text-primary-foreground' : 'text-foreground')}>
                          {formatARS(subtotal)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-label="Ítems para asignar">
                  {order.items.map((item) => {
                    const assigned = personStats.assignedPerItem.get(item.id) ?? { num: 0, den: 1 };
                    const remaining = subFrac({ num: item.quantity, den: 1 }, assigned);
                    const hasRemaining = remaining.num > 0;
                    const forActive = assignments[activePerson]?.[item.id] ?? { num: 0, den: 1 };
                    const unitPrice = itemUnitPrice(item);

                    const itemOwners = Array.from({ length: peopleCount }, (_, pIdx) => ({
                      pIdx,
                      frac: assignments[pIdx]?.[item.id],
                    })).filter((o): o is { pIdx: number; frac: Fraction } => Boolean(o.frac && o.frac.num > 0));

                    const isSharing = sharingItemId === item.id;

                    return (
                      <li key={item.id} className="rounded-xl border border-border p-2.5 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {item.quantity}x {item.productNameSnapshot}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formatARS(unitPrice)} c/u ·{' '}
                              {hasRemaining ? (
                                <span className="font-medium text-amber-600 dark:text-amber-400">
                                  Sin asignar:{' '}
                                  {remaining.den === 1 ? remaining.num : `${remaining.num}/${remaining.den}`}
                                </span>
                              ) : (
                                <span className="font-medium text-emerald-600 dark:text-emerald-400">Completo</span>
                              )}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-7 w-7"
                              disabled={forActive.num <= 0}
                              onClick={() => adjustItemForPerson(activePerson, item.id, -1)}
                              aria-label={`Quitar ${item.productNameSnapshot} de Persona ${activePerson + 1}`}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="min-w-7 text-center text-xs font-semibold">
                              {forActive.num === 0
                                ? '0'
                                : forActive.den === 1
                                  ? forActive.num
                                  : `${forActive.num}/${forActive.den}`}
                            </span>
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-7 w-7"
                              disabled={!hasRemaining}
                              onClick={() => adjustItemForPerson(activePerson, item.id, 1)}
                              aria-label={`Asignar ${item.productNameSnapshot} a Persona ${activePerson + 1}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                            {hasRemaining && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => assignRemainingToActive(item.id)}
                                >
                                  {remaining.den === 1 && remaining.num === item.quantity ? 'Todo' : 'Resto'}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={isSharing ? 'default' : 'outline'}
                                  className="h-7 gap-1 px-2 text-xs"
                                  onClick={() => openSharePicker(item.id)}
                                  aria-label={`Compartir ${item.productNameSnapshot}`}
                                >
                                  <Share2 className="h-3 w-3" aria-hidden />
                                  Compartir
                                </Button>
                              </>
                            )}
                          </div>
                        </div>

                        {isSharing && hasRemaining && (
                          <div className="mt-2.5 space-y-2 rounded-lg bg-secondary/70 p-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">
                                ¿Quiénes comparten{' '}
                                {remaining.den === 1 ? `${remaining.num}x` : `${remaining.num}/${remaining.den}`}{' '}
                                {item.productNameSnapshot}?
                              </span>
                              <button
                                type="button"
                                className="font-medium text-primary-ink hover:underline"
                                onClick={() =>
                                  applyShare(
                                    item.id,
                                    Array.from({ length: peopleCount }, (_, i) => i),
                                  )
                                }
                              >
                                Entre todos ({peopleCount})
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {Array.from({ length: peopleCount }, (_, pIdx) => {
                                const checked = shareParticipants.includes(pIdx);
                                return (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    onClick={() => toggleShareParticipant(pIdx)}
                                    className={cn(
                                      'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                                      checked
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-border bg-background hover:bg-secondary',
                                    )}
                                  >
                                    Persona {pIdx + 1}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => setSharingItemId(null)}
                              >
                                Cancelar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                disabled={shareParticipants.length < 2}
                                onClick={() => applyShare(item.id, shareParticipants)}
                              >
                                Dividir en {shareParticipants.length}
                              </Button>
                            </div>
                          </div>
                        )}

                        {itemOwners.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {itemOwners.map(({ pIdx, frac }) => (
                              <span
                                key={pIdx}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                                  pIdx === activePerson
                                    ? 'bg-primary/15 text-primary-ink'
                                    : 'bg-secondary text-muted-foreground',
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => setActivePerson(pIdx)}
                                  className="hover:underline"
                                >
                                  Persona {pIdx + 1}: {frac.den === 1 ? frac.num : `${frac.num}/${frac.den}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => clearItemForPerson(pIdx, item.id)}
                                  aria-label={`Quitar asignación de Persona ${pIdx + 1}`}
                                  className="rounded-full p-0.5 hover:bg-background/60"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <div className="rounded-xl bg-secondary/60 px-3 py-2 text-xs">
                  {personStats.unassignedItemsCount > 0 ? (
                    <p className="font-medium text-amber-600 dark:text-amber-400">
                      Quedan {personStats.unassignedItemsCount}{' '}
                      {personStats.unassignedItemsCount === 1 ? 'ítem' : 'ítems'} sin asignar por completo.
                    </p>
                  ) : !personStats.everyPersonHasItem ? (
                    <p className="font-medium text-amber-600 dark:text-amber-400">
                      Cada persona debe tener al menos un ítem asignado (o reducí la cantidad de personas).
                    </p>
                  ) : (
                    <p className="font-medium text-emerald-600 dark:text-emerald-400">
                      Todos los ítems están asignados. Listo para dividir y cobrar por separado.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy || Object.keys(assignments).length === 0}
                    onClick={() => {
                      setAssignments({});
                      setSharingItemId(null);
                    }}
                  >
                    Limpiar
                  </Button>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={onClose}>
                      Cancelar
                    </Button>
                    <Button
                      disabled={
                        busy || total <= 0 || personStats.unassignedItemsCount > 0 || !personStats.everyPersonHasItem
                      }
                      onClick={() => void submitByPerson()}
                    >
                      Dividir por persona
                    </Button>
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {onPrintPart && <PaperWidthToggle className="justify-end" />}
            <ul className="max-h-80 space-y-2 overflow-y-auto" aria-label="Partes de la cuenta">
              {order.splits.map((part) => {
                const amount = Number(part.amount);
                const paid = part.status === 'paid';
                const partLabel = part.label || `Parte ${part.partNumber}`;
                return (
                  <li key={part.id} className="rounded-xl border border-border p-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{partLabel}</span>
                      <span className="font-semibold">{formatARS(amount)}</span>
                      {paid ? (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary-ink">
                          Cobrada · {part.paymentMethod ? (METHOD_LABEL[part.paymentMethod] ?? part.paymentMethod) : ''}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {onPrintPart && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => onPrintPart(part.partNumber)}
                              aria-label={`Imprimir cuenta de ${partLabel}`}
                            >
                              <Printer className="size-3.5" aria-hidden /> Imprimir cuenta
                            </Button>
                          )}
                          {canCharge && (
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => void startCharge(part.partNumber)}
                              aria-label={`Cobrar ${partLabel}`}
                            >
                              Cobrar
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                    {part.items && part.items.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {part.items
                          .map((si) => {
                            const item = itemById.get(si.orderItemId);
                            const qtyLabel = formatFrac(si.quantity, si.shareDen ?? 1);
                            return item ? `${qtyLabel} ${item.productNameSnapshot}` : `${qtyLabel} Ítem`;
                          })
                          .join(' · ')}
                      </p>
                    )}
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
                            onClick={() => void confirmCharge(part.partNumber, partLabel, amount)}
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
