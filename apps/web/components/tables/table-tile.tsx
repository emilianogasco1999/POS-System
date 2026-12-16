import type { OpenOrderSummary, TableMapEntry } from '@tano/shared';
import { Armchair, Clock, HandPlatter, UtensilsCrossed } from 'lucide-react';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';
import { minutesSince } from './tables-api';

interface TableTileProps {
  table: TableMapEntry;
  onSelect: (table: TableMapEntry) => void;
  now: number;
}

/** Free vs occupied differ by icon, label, border style and color. */
export function TableTile({ table, onSelect, now }: TableTileProps) {
  const occupied = table.status === 'occupied' && table.order !== null;
  return (
    <button
      type="button"
      onClick={() => onSelect(table)}
      aria-label={`${table.name}, ${occupied ? 'ocupada' : 'libre'}`}
      className={cn(
        'flex min-h-32 w-full flex-col justify-between gap-2 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        occupied
          ? 'border-solid border-primary bg-accent hover:bg-accent/70'
          : 'border-dashed border-border bg-card hover:bg-secondary',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-semibold">{table.name}</p>
        {occupied ? (
          <UtensilsCrossed className="h-5 w-5 text-primary" aria-hidden />
        ) : (
          <Armchair className="h-5 w-5 text-muted-foreground" aria-hidden />
        )}
      </div>
      {occupied && table.order ? (
        <div className="space-y-1">
          <p className="text-xs font-medium text-primary-ink">Ocupada</p>
          <OrderFigures order={table.order} now={now} />
        </div>
      ) : (
        <p className="text-xs font-medium text-muted-foreground">Libre</p>
      )}
    </button>
  );
}

export function OrderFigures({ order, now }: { order: OpenOrderSummary; now: number }) {
  return (
    <>
      <p className="text-lg font-semibold leading-none tabular-nums">{formatARS(order.total)}</p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span>
          {order.itemsCount} {order.itemsCount === 1 ? 'ítem' : 'ítems'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" aria-hidden /> {minutesSince(order.openedAt, now)} min
        </span>
        {order.readyCount > 0 && (
          <span className="inline-flex items-center gap-1 font-medium text-success-ink">
            <HandPlatter className="h-3 w-3" aria-hidden /> {order.readyCount} para llevar
          </span>
        )}
      </p>
    </>
  );
}
