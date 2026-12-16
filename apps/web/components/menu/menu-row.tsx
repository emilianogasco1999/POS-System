import { buttonVariants } from '@/components/ui/button';
import { formatARS } from '@/lib/format';

interface MenuRowProps {
  name: string;
  price: number;
  description?: string | null;
  imageUrl?: string | null;
  /** Without a handler the add button is drawn static (marketing previews). */
  onAdd?: () => void;
  /** Hides the add button, for bars that do not take online orders. */
  readOnly?: boolean;
}

const ADD = buttonVariants({ size: 'sm' });

/** One product line of the public menu, shared by `/m/[slug]` and the landing preview. */
export function MenuRow({ name, price, description, imageUrl, onAdd, readOnly }: MenuRowProps) {
  return (
    <li className="flex items-start gap-3 p-3">
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={name} className="h-16 w-16 shrink-0 rounded-lg object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{name}</p>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="text-sm font-semibold tabular-nums">{formatARS(price)}</span>
        {!readOnly &&
          (onAdd ? (
            <button type="button" onClick={onAdd} className={ADD}>
              Agregar
            </button>
          ) : (
            <span className={ADD} aria-hidden>
              Agregar
            </span>
          ))}
      </div>
    </li>
  );
}
