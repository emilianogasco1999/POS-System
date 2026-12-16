'use client';

import { useEffect, useState } from 'react';
import { ArrowLeftRight, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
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

export interface OrderItemAddition {
  productId: number;
  quantity: number;
  note: string | null;
}

interface CatalogProduct {
  id: number;
  name: string;
  price: string | number;
}

/** A product added to the order (or swapped in); priced at today's catalog price. */
interface NewLine {
  key: number;
  productId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  note: string;
}

interface EditWebOrderDialogProps {
  order: IncomingOrder | null;
  saving: boolean;
  onClose: () => void;
  onSave: (order: IncomingOrder, edits: OrderItemEdit[], additions: OrderItemAddition[]) => void;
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

/** Lets the cashier change, remove, add or swap lines of a pending or accepted web order. */
export function EditWebOrderDialog({ order, saving, onClose, onSave }: EditWebOrderDialogProps) {
  return (
    <ResponsiveDialog
      open={order !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`Modificar pedido #${order?.ticketNumber ?? ''}`}
      description="Ajustá, quitá, agregá o cambiá productos, por ejemplo si no hay stock. Los nuevos se cobran al precio actual."
      className="sm:max-w-lg"
    >
      {/* Keyed by order: every order opens with fresh drafts, no reset effect needed. */}
      {order && <EditForm key={order.id} order={order} saving={saving} onClose={onClose} onSave={onSave} />}
    </ResponsiveDialog>
  );
}

function EditForm({
  order,
  saving,
  onClose,
  onSave,
}: {
  order: IncomingOrder;
  saving: boolean;
  onClose: () => void;
  onSave: EditWebOrderDialogProps['onSave'];
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => toDrafts(order));
  const [newLines, setNewLines] = useState<NewLine[]>([]);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [swapId, setSwapId] = useState<number | null>(null);
  const [nextKey, setNextKey] = useState(1);

  // The catalog is only needed to add or swap; without access to it the dialog still edits quantities.
  useEffect(() => {
    let ignore = false;
    apiClient
      .get<{ data: CatalogProduct[] }>('/api/products?available=true')
      .then((res) => {
        if (!ignore) setCatalog(res.data.data);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, []);

  const productOptions = catalog.map((p) => ({
    value: p.id,
    label: `${p.name} · ${formatARS(Number(p.price))}`,
  }));

  const addProduct = (productId: number, quantity = 1) => {
    const product = catalog.find((p) => p.id === productId);
    if (!product) return;
    setNewLines((cur) => [
      ...cur,
      { key: nextKey, productId, name: product.name, unitPrice: Number(product.price), quantity, note: '' },
    ]);
    setNextKey((k) => k + 1);
  };

  const swapWith = (draftId: number, productId: number) => {
    const draft = drafts.find((d) => d.id === draftId);
    if (!draft) return;
    patch(draftId, { quantity: 0 });
    addProduct(productId, Math.max(draft.quantity, 1));
    setSwapId(null);
  };

  const patchNew = (key: number, change: Partial<NewLine>) =>
    setNewLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...change } : l)));

  const patch = (id: number, change: Partial<Draft>) =>
    setDrafts((cur) => cur.map((d) => (d.id === id ? { ...d, ...change } : d)));

  const liveNew = newLines.filter((l) => l.quantity > 0);
  const total =
    drafts.reduce((sum, d) => sum + d.unitPrice * d.quantity, 0) +
    liveNew.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const remaining = drafts.filter((d) => d.quantity > 0).length + liveNew.length;
  const changed =
    liveNew.length > 0 ||
    order.items.some((item) => {
      const d = drafts.find((x) => x.id === item.id);
      return d !== undefined && (d.quantity !== item.quantity || d.note.trim() !== (item.note ?? ''));
    });

  const save = () => {
    onSave(
      order,
      drafts.map((d) => ({ id: d.id, quantity: d.quantity, note: d.note.trim() || null })),
      liveNew.map((l) => ({ productId: l.productId, quantity: l.quantity, note: l.note.trim() || null })),
    );
  };

  return (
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
                    <span className="w-6 text-center text-sm font-medium tabular-nums">{d.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Agregar una unidad de ${d.name}`}
                      onClick={() => patch(d.id, { quantity: Math.min(999, d.quantity + 1) })}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    {!removed && catalog.length > 0 && (
                      <button
                        type="button"
                        aria-label={`Cambiar ${d.name} por otro producto`}
                        aria-pressed={swapId === d.id}
                        onClick={() => setSwapId(swapId === d.id ? null : d.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </button>
                    )}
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
                {swapId === d.id && !removed && (
                  <Combobox
                    value={null}
                    onChange={(v) => swapWith(d.id, Number(v))}
                    options={productOptions}
                    placeholder="Cambiar por…"
                    searchPlaceholder="Buscar producto…"
                  />
                )}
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
          {newLines.map((l) => (
            <li key={`new-${l.key}`} className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {l.name} <span className="text-xs font-medium text-primary-ink">Nuevo</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{formatARS(l.unitPrice)} c/u · precio actual</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Quitar una unidad de ${l.name}`}
                    onClick={() => patchNew(l.key, { quantity: l.quantity - 1 })}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-medium tabular-nums">{l.quantity}</span>
                  <button
                    type="button"
                    aria-label={`Agregar una unidad de ${l.name}`}
                    onClick={() => patchNew(l.key, { quantity: Math.min(999, l.quantity + 1) })}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar ${l.name}`}
                    onClick={() => setNewLines((cur) => cur.filter((x) => x.key !== l.key))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <Input
                value={l.note}
                onChange={(e) => patchNew(l.key, { note: e.target.value })}
                maxLength={255}
                placeholder="Nota (ej: sin hielo)"
                aria-label={`Nota para ${l.name}`}
                className="h-8 text-xs"
              />
            </li>
          ))}
        </ul>

        {catalog.length > 0 && (
          <Combobox
            value={null}
            onChange={(v) => addProduct(Number(v))}
            options={productOptions}
            placeholder="Agregar producto…"
            searchPlaceholder="Buscar producto…"
          />
        )}

        <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
          <span className="text-sm font-semibold">Nuevo total</span>
          <span className="text-lg font-semibold tabular-nums">{formatARS(total)}</span>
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
  );
}
