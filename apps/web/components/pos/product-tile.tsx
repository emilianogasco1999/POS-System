import type { Ref } from 'react';
import { cn } from '@/lib/utils';
import { formatARS } from '@/lib/format';

interface ProductTileProps {
  name: string;
  price: number;
  imageUrl?: string | null;
  /** Units already in the order; highlights the tile and shows a count. */
  quantity?: number;
  focused?: boolean;
  /** Without a handler the tile renders as a static element (marketing previews). */
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}

const BASE =
  'flex min-h-24 flex-col justify-between gap-3 rounded-xl border p-3 text-left transition-colors';

/** Product card shared by the cashier screen and the landing preview. */
export function ProductTile({ name, price, imageUrl, quantity, focused, onClick, ref }: ProductTileProps) {
  const inOrder = quantity !== undefined && quantity > 0;
  const className = cn(
    BASE,
    inOrder ? 'border-primary bg-accent' : 'border-border bg-card',
    onClick && 'hover:bg-muted/40 active:translate-y-px',
    focused && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
  );
  const content = (
    <>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-20 w-full rounded-lg object-cover" />
      )}
      <p className="line-clamp-2 text-sm font-medium leading-snug">{name}</p>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold tabular-nums">{formatARS(price)}</span>
        {inOrder && (
          <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-primary px-1.5 text-xs font-medium tabular-nums text-primary-foreground">
            {quantity}
          </span>
        )}
      </div>
    </>
  );

  if (!onClick) return <div className={className}>{content}</div>;
  return (
    <button ref={ref} type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}
