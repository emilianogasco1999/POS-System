import { FileText, Phone, CreditCard } from 'lucide-react';
import { MenuRow } from '@/components/menu/menu-row';

const channels = [
  {
    icon: FileText,
    title: 'Carta QR pública',
    desc: 'Un link y un QR para que tus clientes vean el menú desde el celular, sin instalar nada.',
  },
  {
    icon: Phone,
    title: 'Pedido web por WhatsApp',
    desc: 'El cliente arma el pedido para delivery o retiro, y te llega por WhatsApp con todos los detalles. Sin aplicaciones ni comisiones.',
  },
  {
    icon: CreditCard,
    title: 'Cobro con QR de Mercado Pago',
    desc: 'Generá un QR por el monto exacto y el pago se confirma automáticamente en el sistema.',
  },
];

const menuItems = [
  { name: 'Aperol Spritz', description: 'Aperol, espumante, soda y naranja', price: 11000 },
  { name: 'Gin Tonic', description: 'Gin, tónica, pepino y limón', price: 10500 },
  { name: 'Negroni', description: 'Gin, Campari y vermut rosso', price: 11500 },
];

export function LandingChannels() {
  return (
    <section
      id="canales"
      aria-labelledby="canales-heading"
      className="py-16 md:py-24 px-5 md:px-8 bg-background border-y border-border"
    >
      <div className="max-w-[1100px] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-16 items-center">

          {/* Public menu preview: same header and rows as /m/[slug] */}
          <div
            className="overflow-hidden rounded-xl border border-border bg-background"
            role="img"
            aria-label="Vista previa de la carta pública de Tano"
          >
            <div className="border-b border-border bg-card px-4 py-4" aria-hidden>
              <p className="text-lg font-semibold">Bar La Esquina</p>
            </div>
            <div className="space-y-3 p-4" aria-hidden>
              <p className="text-base font-semibold">Tragos</p>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {menuItems.map((item) => (
                  <MenuRow key={item.name} {...item} />
                ))}
              </ul>
            </div>
          </div>

          {/* Text */}
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-4">
              Canales propios
            </p>
            <h2
              id="canales-heading"
              className="text-3xl md:text-4xl font-medium text-foreground mb-4"
            >
              Vendé por tus canales, sin pagar comisiones
            </h2>
            <p className="text-muted-foreground leading-relaxed mb-8">
              Tano te da tu carta digital y tu canal de pedidos web. Los pedidos llegan a tu WhatsApp y al sistema. Sin intermediarios.
            </p>

            <ul className="flex flex-col gap-5" role="list">
              {channels.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-[17px] h-[17px] text-muted-foreground" strokeWidth={1.5} aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground mb-0.5">{title}</p>
                    <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
