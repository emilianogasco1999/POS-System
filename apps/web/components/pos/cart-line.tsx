import type { ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatARS } from '@/lib/format';

interface CartLineProps {
  name: string;
  unitPrice: number;
  quantity: number;
  /** Adds or removes units. Without it the stepper is drawn static (marketing previews). */
  onQtyChange?: (delta: 1 | -1) => void;
  /** Optional note field rendered under the stepper. */
  note?: ReactNode;
}

const STEP = 'flex size-8 items-center justify-center rounded-lg border border-border bg-card';

/** Order line shared by the cashier screen and the landing preview. */
export function CartLine({ name, unitPrice, quantity, onQtyChange, note }: CartLineProps) {
  return (
    <div className="space-y-2.5 rounded-xl border border-border p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug">{name}</p>
        <span className="text-sm font-medium tabular-nums">{formatARS(unitPrice * quantity)}</span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs tabular-nums text-muted-foreground">{formatARS(unitPrice)} c/u</span>
        <div className="flex items-center gap-2">
          {onQtyChange ? (
            <button
              type="button"
              onClick={() => onQtyChange(-1)}
              aria-label={`Quitar uno de ${name}`}
              className={`${STEP} transition-colors hover:bg-muted`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className={STEP} aria-hidden>
              <Minus className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="w-6 text-center text-sm font-medium tabular-nums">{quantity}</span>
          {onQtyChange ? (
            <button
              type="button"
              onClick={() => onQtyChange(1)}
              aria-label={`Agregar uno de ${name}`}
              className={`${STEP} transition-colors hover:bg-muted`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className={STEP} aria-hidden>
              <Plus className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
      </div>
      {note}
    </div>
  );
}
