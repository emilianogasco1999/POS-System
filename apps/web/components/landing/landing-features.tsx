import { Clock, CreditCard, DollarSign, Users, LayoutGrid, Phone } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const features: { icon: LucideIcon; title: string; desc: string }[] = [
  {
    icon: Clock,
    title: 'Venta rápida en mostrador',
    desc: 'Agregá productos al carrito, elegí el medio de pago y confirmá. El ticket se imprime en segundos. Efectivo, transferencia, tarjeta o QR.',
  },
  {
    icon: CreditCard,
    title: 'Cobro con QR de Mercado Pago',
    desc: 'Vinculá tu cuenta de MP y generá un QR por el monto exacto. El pago se confirma automáticamente, sin cargar valores a mano.',
  },
  {
    icon: DollarSign,
    title: 'Cierre de caja con arqueo ciego',
    desc: 'Declarás el efectivo antes de ver el esperado. Tano calcula la diferencia, registra quién cerró y guarda el historial de cada turno.',
  },
  {
    icon: Users,
    title: 'Usuarios con roles y permisos',
    desc: 'Cajeros, encargados, mozos, barra y cocina. Cada rol tiene sus permisos. Los usuarios entran con PIN, sin contraseñas.',
  },
  {
    icon: LayoutGrid,
    title: 'Reporte del día y ventas',
    desc: 'Ventas por medio de pago, productos más vendidos y diferencias de caja. Exportación a Excel disponible en el plan Premium.',
  },
  {
    icon: Phone,
    title: 'Carta QR y pedidos por WhatsApp',
    desc: 'Tu carta pública con un link y un QR. Los clientes arman el pedido y lo envían directo a tu WhatsApp. Sin comisiones, sin apps de terceros.',
  },
];

function FeatureCard({ icon: Icon, title, desc }: (typeof features)[number]) {
  return (
    <div className="p-6 md:p-8 flex flex-col gap-4">
      <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
        <Icon className="w-[17px] h-[17px] text-primary" strokeWidth={1.8} aria-hidden />
      </div>
      <div>
        <h3 className="text-sm font-semibold text-foreground mb-1.5">{title}</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p>
      </div>
    </div>
  );
}

export function LandingFeatures() {
  const row1 = features.slice(0, 3);
  const row2 = features.slice(3);

  return (
    <section id="servicios" aria-labelledby="servicios-heading" className="py-16 md:py-24 px-5 md:px-8">
      <div className="max-w-[1100px] mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs font-medium text-primary uppercase tracking-widest mb-4">
            Qué resuelve Tano
          </p>
          <h2 id="servicios-heading" className="text-3xl md:text-4xl font-medium tracking-tight text-foreground mb-4">
            Todo lo que un bar necesita para operar
          </h2>
          <p className="text-muted-foreground leading-relaxed max-w-lg mx-auto">
            Desde la primera venta del turno hasta el cierre de caja, sin papeles ni errores de cálculo.
          </p>
        </div>

        <div className="border border-border rounded-2xl overflow-hidden">
          {/* Row 1 */}
          <div className="grid grid-cols-1 md:grid-cols-3 border-b border-border divide-y divide-border md:divide-y-0 md:divide-x md:divide-border">
            {row1.map((f) => <FeatureCard key={f.title} {...f} />)}
          </div>
          {/* Row 2 */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y divide-border md:divide-y-0 md:divide-x md:divide-border">
            {row2.map((f) => <FeatureCard key={f.title} {...f} />)}
          </div>
        </div>
      </div>
    </section>
  );
}
