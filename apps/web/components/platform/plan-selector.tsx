'use client';

import { Check } from 'lucide-react';
import { MAX_ADMINS_BY_PLAN, TENANT_PLAN, type TenantPlan } from '@tano/shared';
import { cn } from '@/lib/utils';

/** Cash registers a new bar gets by default with each plan (the superadmin can change it). */
export const DEFAULT_REGISTERS: Record<TenantPlan, number> = { standard: 2, premium: 6 };

/** Monthly price in ARS. */
const PLAN_PRICE_ARS: Record<TenantPlan, number> = { standard: 50_000, premium: 70_000 };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface PlanInfo {
  name: string;
  description: string;
  /** Line shown before the list when the plan builds on another one. */
  includes?: string;
  features: string[];
}

const PLAN_INFO: Record<TenantPlan, PlanInfo> = {
  standard: {
    name: 'Estándar',
    description: 'Para bares que venden por mostrador y quieren orden en la caja.',
    features: [
      'Venta por mostrador con notas por ítem',
      'Cobro en efectivo, tarjeta, transferencia, QR y QR de Mercado Pago',
      `Hasta ${plural(DEFAULT_REGISTERS.standard, 'caja', 'cajas')} con turnos y arqueo ciego`,
      'Perfiles con PIN, roles y permisos editables',
      'Carta QR y pedidos por WhatsApp',
      'Reporte del día e historial de turnos',
      plural(MAX_ADMINS_BY_PLAN.standard, 'administrador', 'administradores'),
    ],
  },
  premium: {
    name: 'Premium',
    description: 'Para bares con salón, mozos y cocina que atienden en mesa.',
    includes: 'Todo lo del Estándar, más:',
    features: [
      'Mesas y cuentas abiertas con nombre',
      'Mover consumos y dividir la cuenta',
      'Comandas de barra y cocina en pantalla',
      `Hasta ${plural(DEFAULT_REGISTERS.premium, 'caja', 'cajas')} simultáneas`,
      `Hasta ${plural(MAX_ADMINS_BY_PLAN.premium, 'administrador', 'administradores')}`,
    ],
  },
};

const priceFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** Two cards to pick the plan, each with what it includes and its monthly price. */
export function PlanSelector({ value, onChange }: { value: TenantPlan; onChange: (plan: TenantPlan) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Plan">
      {TENANT_PLAN.map((plan) => {
        const info = PLAN_INFO[plan];
        const selected = value === plan;
        return (
          <button
            key={plan}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(plan)}
            className={cn(
              'flex flex-col rounded-2xl p-4 text-left transition-colors',
              selected
                ? 'border-2 border-primary bg-accent/40 shadow-sm'
                : 'border border-border bg-card hover:bg-muted/50',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">{info.name}</span>
              <span
                aria-hidden
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full border',
                  selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                )}
              >
                {selected && <Check className="h-3 w-3" />}
              </span>
            </div>
            <p className="mt-2">
              <span className="text-3xl font-bold tracking-tight">${priceFormat.format(PLAN_PRICE_ARS[plan])}</span>
              <span className="ml-1 text-sm text-muted-foreground">/mes</span>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{info.description}</p>
            <div className="my-3 border-t border-border" />
            {info.includes && <p className="mb-2 text-sm font-semibold">{info.includes}</p>}
            <ul className="space-y-1.5">
              {info.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </button>
        );
      })}
    </div>
  );
}
