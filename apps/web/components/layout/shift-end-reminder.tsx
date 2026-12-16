'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlarmClock } from 'lucide-react';
import { usePosStore } from '@/core/store/pos.store';
import { formatClock, minutesUntil } from '@/lib/shift-time';

/** Minutes before the planned end when the reminder starts to show. */
const WARN_MINUTES = 15;

/**
 * Reminds the cashier that the shift is about to end, or already should have. Informational:
 * it never closes the shift, it only points to where to close it.
 */
export function ShiftEndReminder() {
  const plannedEndAt = usePosStore((s) => s.shift?.plannedEndAt ?? null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!plannedEndAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [plannedEndAt]);

  if (!plannedEndAt) return null;
  const minutes = minutesUntil(plannedEndAt, now);
  if (minutes > WARN_MINUTES) return null;

  const overdue = minutes <= 0;
  return (
    <div
      role="status"
      className={
        overdue
          ? 'flex items-center gap-2 border-b border-destructive/20 bg-destructive-bg px-4 py-2 text-sm font-medium text-destructive-ink'
          : 'flex items-center gap-2 border-b border-warning/20 bg-warning-bg px-4 py-2 text-sm font-medium text-warning-ink'
      }
    >
      <AlarmClock className="size-4 shrink-0" strokeWidth={1.5} />
      <span className="flex-1">
        {overdue
          ? `Tu jornada terminó a las ${formatClock(plannedEndAt)}. Cerrá la caja cuando puedas.`
          : `Tu jornada termina a las ${formatClock(plannedEndAt)} (en ${minutes} min).`}
      </span>
      <Link href="/cash-registers" className="shrink-0 underline">
        Ir a cajas
      </Link>
    </div>
  );
}
