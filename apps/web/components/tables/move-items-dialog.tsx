'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { errorText } from '@/core/api/payments';
import { formatARS } from '@/core/store/pos.store';
import { fetchTableMap, moveItems, type TableOrder } from './tables-api';

interface Target {
  key: string;
  label: string;
  body: { targetTableId: number } | { targetOrderId: number };
}

interface MoveItemsDialogProps {
  order: TableOrder;
  open: boolean;
  onClose: () => void;
  /** Items were moved: refresh the order and the map. */
  /** `sourceGone`: every item moved, so the origin order was deleted and its table is free. */
  onMoved: (result: { sourceGone: boolean }) => void;
}

/** Pick lines (and how many units of each) and the table or account that receives them. */
export function MoveItemsDialog({ order, open, onClose, onMoved }: MoveItemsDialogProps) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [targets, setTargets] = useState<Target[]>([]);
  const [targetKey, setTargetKey] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuantities({});
    setTargetKey('');
    fetchTableMap()
      .then((map) => {
        const list: Target[] = [
          ...map.tables
            .filter((t) => t.id !== order.table?.id)
            .map((t) => ({
              key: `t:${t.id}`,
              label: `${t.name} (${t.status === 'free' ? 'libre' : 'ocupada'})`,
              body: { targetTableId: t.id },
            })),
          ...map.accounts
            .filter((a) => a.id !== order.id)
            .map((a) => ({
              key: `o:${a.id}`,
              label: `Cuenta: ${a.accountName ?? `#${a.ticketNumber}`}`,
              body: { targetOrderId: a.id },
            })),
        ];
        setTargets(list);
      })
      .catch((err) => toast.error(errorText(err, 'No se pudieron cargar las mesas')));
  }, [open, order.id, order.table?.id]);

  const selected = useMemo(
    () =>
      order.items
        .map((i) => ({ itemId: i.id, quantity: quantities[i.id] ?? 0 }))
        .filter((i) => i.quantity > 0),
    [order.items, quantities],
  );
  const target = targets.find((t) => t.key === targetKey);

  const setQty = (itemId: number, max: number, value: number) =>
    setQuantities((q) => ({ ...q, [itemId]: Math.min(max, Math.max(0, value)) }));

  const confirm = async () => {
    if (!target || selected.length === 0) return;
    setBusy(true);
    try {
      const sourceGone = await moveItems(order.id, { ...target.body, items: selected });
      toast.success(`Se movieron los ítems a ${target.label.replace(/ \((libre|ocupada)\)$/, '')}`);
      onMoved({ sourceGone });
      onClose();
    } catch (err) {
      toast.error(errorText(err, 'No se pudieron mover los ítems'));
      onMoved({ sourceGone: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Mover ítems"
      description="Elegí los ítems y la mesa o cuenta que los recibe."
      className="sm:max-w-md"
    >
      <div className="space-y-4">
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {order.items.map((item) => {
            const qty = quantities[item.id] ?? 0;
            return (
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{item.productNameSnapshot}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.quantity} en la cuenta · {formatARS(Number(item.subtotal))}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Menos ${item.productNameSnapshot}`}
                    disabled={qty === 0}
                    onClick={() => setQty(item.id, item.quantity, qty - 1)}
                  >
                    −
                  </Button>
                  <span className="w-6 text-center font-semibold" aria-live="polite">
                    {qty}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Más ${item.productNameSnapshot}`}
                    disabled={qty >= item.quantity}
                    onClick={() => setQty(item.id, item.quantity, qty + 1)}
                  >
                    +
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="space-y-1.5">
          <Label htmlFor="move-target">Mover a</Label>
          <Select id="move-target" value={targetKey} onChange={(e) => setTargetKey(e.target.value)}>
            <option value="">Elegí una mesa o cuenta</option>
            {targets.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">Si la mesa está libre, se abre con los ítems movidos.</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void confirm()} disabled={busy || !target || selected.length === 0}>
            Mover ítems
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
