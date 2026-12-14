'use client';

import { useEffect, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { formatARS } from '@/core/store/pos.store';
import type { IncomingOrder } from '@/components/pos/web-order-row';

interface Draft {
  id: number;
  name: string;
  unitPrice: number;
  quantity: number;
  note: string;
}

export interface OrderItemEdit {
  id: number;
  quantity: number;
  note: string | null;
}

interface EditWebOrderDialogProps {
  order: IncomingOrder | null;
  saving: boolean;
  onClose: () => void;
  onSave: (order: IncomingOrder, edits: OrderItemEdit[]) => void;
}

function toDrafts(order: IncomingOrder): Draft[] {
  return order.items.map((item) => ({
    id: item.id,
    name: item.productNameSnapshot,
    unitPrice: Number(item.subtotal) / item.quantity,
    quantity: item.quantity,
    note: item.note ?? '',
  }));
}

/** Lets the cashier drop, reduce or annotate lines of a pending or accepted web order. */
export function EditWebOrderDialog({ order, saving, onClose, onSave }: EditWebOrderDialogProps) {
  const [drafts, setDrafts] = useState<Draft[]>([]);

  useEffect(() => {
    setDrafts(order ? toDrafts(order) : []);
  }, [order]);

  const patch = (id: number, change: Partial<Draft>) =>
    setDrafts((cur) => cur.map((d) => (d.id === id ? { ...d, ...change } : d)));

  const total = drafts.reduce((sum, d) => sum + d.unitPrice * d.quantity, 0);
  const remaining = drafts.filter((d) => d.quantity > 0).length;
  const changed =
    order !== null &&
    order.items.some((item) => {
      const d = drafts.find((x) => x.id === item.id);
      return d !== undefined && (d.quantity !== item.quantity || d.note.trim() !== (item.note ?? ''));
    });

  const save = () => {
    if (!order) return;
    onSave(
      order,
      drafts.map((d) => ({ id: d.id, quantity: d.quantity, note: d.note.trim() || null })),
    );
  };

  return (
    <ResponsiveDialog
      open={order !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`Modificar pedido #${order?.ticketNumber ?? ''}`}
      description="Quitá o ajustá productos, por ejemplo si no hay stock. El total se recalcula."
      className="sm:max-w-lg"
    >
      <div className="space-y-4">
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
          {drafts.map((d) => {
            const removed = d.quantity === 0;
            return (
              <li key={d.id} className="space-y-2 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-semibold ${removed ? 'text-muted-foreground line-through' : ''}`}>
                      {d.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatARS(d.unitPrice)} c/u</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Quitar una unidad de ${d.name}`}
                      disabled={removed}
                      onClick={() => patch(d.id, { quantity: d.quantity - 1 })}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-bold">{d.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Agregar una unidad de ${d.name}`}
                      onClick={() => patch(d.id, { quantity: Math.min(999, d.quantity + 1) })}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={removed ? `Restaurar ${d.name}` : `Eliminar ${d.name}`}
                      onClick={() => patch(d.id, { quantity: removed ? 1 : 0 })}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
                    >
                      {removed ? <Plus className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                {!removed && (
                  <Input
                    value={d.note}
                    onChange={(e) => patch(d.id, { note: e.target.value })}
                    maxLength={255}
                    placeholder="Nota (ej: sin hielo)"
                    aria-label={`Nota para ${d.name}`}
                    className="h-8 text-xs"
                  />
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
          <span className="text-sm font-semibold">Nuevo total</span>
          <span className="text-lg font-bold text-primary">{formatARS(total)}</span>
        </div>
        {remaining === 0 && (
          <p className="text-xs text-destructive">
            Tiene que quedar al menos un producto. Para anular todo el pedido, rechazalo.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving || remaining === 0 || !changed}>
            Guardar cambios
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
