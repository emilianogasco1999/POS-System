import { CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

/** Cash difference shown with text, icon and color so it never relies on color alone. */
export function DifferenceBadge({ difference }: { difference: number }) {
  const { label, Icon, tone } =
    difference < 0
      ? { label: 'Faltante', Icon: TrendingDown, tone: 'bg-destructive/10 text-destructive' }
      : difference > 0
        ? { label: 'Sobrante', Icon: TrendingUp, tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' }
        : { label: 'Exacto', Icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' };
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold', tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
      {difference !== 0 && <span>{formatARS(Math.abs(difference))}</span>}
    </span>
  );
}
