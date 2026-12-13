'use client';

import { cn } from '@/lib/utils';

export type FulfillmentFilter = 'all' | 'pickup' | 'delivery';

export const FULFILLMENT_OPTIONS: ReadonlyArray<readonly [FulfillmentFilter, string]> = [
  ['all', 'Todos'],
  ['pickup', 'Retiro'],
  ['delivery', 'Delivery'],
];

/** Segmented control shared by the filters of Pedidos web. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap rounded-xl bg-secondary p-1">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
            value === key ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
