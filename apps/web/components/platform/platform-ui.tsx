'use client';

import { Copy, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SubscriptionStatus, TenantPlan } from '@tano/shared';

export const PIN_HINT = 'De 4 a 6 dígitos';

export function PlanBadge({ plan }: { plan: TenantPlan }) {
  return plan === 'premium' ? (
    <Badge variant="secondary" className="bg-accent text-primary-ink">
      Premium
    </Badge>
  ) : (
    <Badge variant="secondary">Estándar</Badge>
  );
}

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: 'Prueba',
  active: 'Activo',
  past_due: 'Pago vencido',
  cancelled: 'Cancelado',
};

export function StatusBadge({ status }: { status: SubscriptionStatus }) {
  const variant = { active: 'success', trial: 'info', past_due: 'warning', cancelled: 'destructive' }[status] as
    | 'success'
    | 'info'
    | 'warning'
    | 'destructive';
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

/** Today in Argentina as YYYY-MM-DD. */
export function todayString(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

/** Whether the subscription end date (YYYY-MM-DD) is already behind us. Informational only. */
export function isExpired(endsAt: string | null): boolean {
  return endsAt !== null && endsAt < todayString();
}

/** "2026-06-30" -> "30/06/2026" (a calendar day, no time zone shift). */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

export function ExpiredBadge({ endsAt }: { endsAt: string | null }) {
  return isExpired(endsAt) ? <Badge variant="destructive">Vencido</Badge> : null;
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

/** Random 6-digit PIN, never all-equal or a straight run such as 123456. */
export function generatePin(): string {
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const pin = String(buffer[0]! % 1_000_000).padStart(6, '0');
    const trivial = /^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin);
    if (!trivial) return pin;
  }
}

/** "Generar PIN" button; once generated, the PIN is shown in the clear so it can be copied and handed over. */
export function PinGenerator({ generated, onGenerate }: { generated: string | null; onGenerate: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(generated ?? '');
      toast.success('PIN copiado');
    } catch {
      toast.error('No se pudo copiar el PIN');
    }
  };

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" onClick={onGenerate}>
        <KeyRound />
        {generated ? 'Generar otro PIN' : 'Generar PIN'}
      </Button>
      {generated && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-secondary/50 px-3 py-2">
          <span className="text-xs text-muted-foreground">PIN generado</span>
          <span className="font-mono text-lg font-semibold tracking-widest" aria-label="PIN generado">
            {generated}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={copy}>
            <Copy />
            Copiar
          </Button>
          <span className="w-full text-xs text-muted-foreground">
            Anotalo o copialo ahora: después no se puede volver a ver.
          </span>
        </div>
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
