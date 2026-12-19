import type { PrepStatus } from '@tano/shared';
import { CheckCheck, ChefHat, HandPlatter, PackageCheck, PencilLine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PREP_LABELS } from './tables-api';

const STYLES: Record<PrepStatus, { icon: typeof ChefHat; className: string }> = {
  draft: { icon: PencilLine, className: 'bg-secondary text-foreground' },
  pending: { icon: ChefHat, className: 'bg-warning-bg text-warning-ink' },
  ready: { icon: HandPlatter, className: 'bg-success-bg text-success-ink' },
  picked_up: { icon: PackageCheck, className: 'bg-info-bg text-info-ink' },
  delivered: { icon: CheckCheck, className: 'bg-secondary text-muted-foreground' },
};

/** Preparation status of an item: icon + text, never color alone. */
export function PrepBadge({ status }: { status: PrepStatus }) {
  const { icon: Icon, className } = STYLES[status];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium', className)}>
      <Icon className="h-3 w-3" aria-hidden />
      {PREP_LABELS[status]}
    </span>
  );
}

/** Shows who picked up and/or delivered an item once it moved past `ready`. */
export function PrepOperatorNote({
  pickedUpBy,
  deliveredBy,
}: {
  pickedUpBy?: { name: string } | null;
  deliveredBy?: { name: string } | null;
}) {
  const picked = pickedUpBy?.name ?? null;
  const delivered = deliveredBy?.name ?? null;
  if (!picked && !delivered) return null;

  let text: string;
  if (picked && delivered) {
    text = picked === delivered ? `Retiró y entregó ${delivered}` : `Retiró ${picked} · Entregó ${delivered}`;
  } else if (picked) {
    text = `Retiró ${picked}`;
  } else {
    text = `Entregó ${delivered}`;
  }

  return <span className="text-xs text-muted-foreground">{text}</span>;
}
