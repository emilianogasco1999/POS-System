'use client';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SubscriptionStatus, TenantPlan } from '@tano/shared';

export const PIN_HINT = 'De 4 a 6 dígitos';

export function PlanBadge({ plan }: { plan: TenantPlan }) {
  return <Badge variant={plan === 'premium' ? 'default' : 'secondary'}>{plan === 'premium' ? 'Premium' : 'Estándar'}</Badge>;
}

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: 'Prueba',
  active: 'Activo',
  past_due: 'Pago vencido',
  cancelled: 'Cancelado',
};

export function StatusBadge({ status }: { status: SubscriptionStatus }) {
  const variant = status === 'active' ? 'outline' : status === 'trial' ? 'secondary' : 'destructive';
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

/** Label + input + inline error, wired with aria attributes. */
export function Field({
  id,
  label,
  error,
  hint,
  ...inputProps
}: { id: string; label: string; error?: string; hint?: string } & Omit<React.ComponentProps<'input'>, 'id'>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} {...inputProps} />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/** Keeps only digits, up to 6 (the PIN limit). */
export const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, 6);

/** Spanish message for the first shared-schema issue of each field. */
export const PIN_ERROR = 'El PIN debe tener de 4 a 6 dígitos';
export const PIN_MISMATCH = 'Los PIN no coinciden';

/** "Bar Ñandú 2" -> "bar-nandu-2". */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}
