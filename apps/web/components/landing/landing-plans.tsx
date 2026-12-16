import Link from 'next/link';
import { Check, Lock } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from 'cn';

const standardFeatures = [
  { text: 'Venta rápida en mostrador', available: true },
  { text: '1 caja simultánea', available: true },
  { text: 'Usuarios ilimitados con PIN', available: true },
  { text: 'Cobro con QR de Mercado Pago', available: true },
  { text: 'Carta QR + pedidos por WhatsApp', available: true },
  { text: 'Ticket impreso (80 mm)', available: true },
  { text: 'Reporte del día', available: true },
  { text: 'Mesas y cuentas abiertas', available: false },
  { text: 'Pantalla de barra y cocina', available: false },
];

const premiumFeatures = [
  { text: 'Todo lo del plan Estándar', available: true },
  { text: 'Cajas simultáneas ilimitadas', available: true },
  { text: 'Mesas y cuentas abiertas', available: true },
  { text: 'Dividir cuenta y mover consumos', available: true },
  { text: 'Pantalla de comandas de barra', available: true },
  { text: 'Pantalla de comandas de cocina', available: true },
  { text: 'Registrar gastos', available: true },
  { text: 'Reportes avanzados + Excel', available: true },
  { text: 'Hasta 3 administradores', available: true },
];

export function LandingPlans() {
  return (
    <section id="planes" aria-labelledby="planes-heading" className="py-16 md:py-24 px-5 md:px-8 bg-muted/30">
      <div className="max-w-[1100px] mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs font-medium text-primary uppercase tracking-widest mb-4">
            Precios
          </p>
          <h2 id="planes-heading" className="text-3xl md:text-4xl font-medium tracking-tight text-foreground mb-4">
            Dos planes, sin sorpresas
          </h2>
          <p className="text-muted-foreground leading-relaxed max-w-lg mx-auto">
            Empezás con un período de prueba. Cuando decidís, pagás por mes y cancelás cuando quieras.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          {/* Standard */}
          <div className="relative bg-card border border-border rounded-2xl p-7 flex flex-col">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-2">Estándar</p>
            <div className="text-[40px] font-semibold text-foreground leading-none tracking-tight tabular-nums mb-1">
              $50.000
            </div>
            <p className="text-sm text-muted-foreground mb-6">por mes + IVA</p>
            <hr className="border-border mb-6" />

            <ul className="flex flex-col gap-2.5 mb-8 flex-1" role="list">
              {standardFeatures.map(({ text, available }) => (
                <li key={text} className={`flex items-start gap-2.5 text-sm ${available ? 'text-muted-foreground' : 'text-muted-foreground/50'}`}>
                  {available ? (
                    <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" strokeWidth={2} aria-hidden />
                  ) : (
                    <Lock className="w-4 h-4 text-muted-foreground/40 mt-0.5 shrink-0" strokeWidth={1.8} aria-hidden />
                  )}
                  {text}
                </li>
              ))}
            </ul>

            <Link href="#contacto" className={cn(buttonVariants({ variant: 'outline' }), 'w-full justify-center')}>
              Empezar prueba gratis
            </Link>
            <p className="text-xs text-muted-foreground/70 text-center mt-3">
              Facturación electrónica ARCA: <span className="text-muted-foreground">opcional</span>
            </p>
          </div>

          {/* Premium */}
          <div className="relative bg-card border-2 border-primary/30 rounded-2xl p-7 flex flex-col">
            <div className="absolute -top-px right-6 text-[11px] font-semibold text-primary-foreground bg-primary px-2.5 py-1 rounded-b-lg tracking-wide uppercase">
              Popular
            </div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-2">Premium</p>
            <div className="text-[40px] font-semibold text-foreground leading-none tracking-tight tabular-nums mb-1">
              $70.000
            </div>
            <p className="text-sm text-muted-foreground mb-6">por mes + IVA</p>
            <hr className="border-border mb-6" />

            <ul className="flex flex-col gap-2.5 mb-8 flex-1" role="list">
              {premiumFeatures.map(({ text }) => (
                <li key={text} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" strokeWidth={2} aria-hidden />
                  {text}
                </li>
              ))}
            </ul>

            <Link href="#contacto" className={cn(buttonVariants(), 'w-full justify-center')}>
              Empezar prueba gratis
            </Link>
            <p className="text-xs text-muted-foreground/70 text-center mt-3">
              Facturación electrónica ARCA: <span className="text-muted-foreground">opcional</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
