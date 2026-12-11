import type { PrepStatus } from '@tano/shared';
import { CheckCheck, ChefHat, HandPlatter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PREP_LABELS } from './tables-api';

const STYLES: Record<PrepStatus, { icon: typeof ChefHat; className: string }> = {
  pending: { icon: ChefHat, className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  ready: { icon: HandPlatter, className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' },
  delivered: { icon: CheckCheck, className: 'bg-secondary text-muted-foreground' },
};

/** Preparation status of an item: icon + text, never color alone. */
export function PrepBadge({ status }: { status: PrepStatus }) {
  const { icon: Icon, className } = STYLES[status];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-2xl px-2 py-0.5 text-xs font-medium', className)}>
      <Icon className="h-3 w-3" aria-hidden />
      {PREP_LABELS[status]}
    </span>
  );
}
