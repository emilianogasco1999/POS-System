import { FileText, Phone, CreditCard, Plus } from 'lucide-react';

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
  { name: 'Fernet y Coca', price: '$2.800' },
  { name: 'Campari Orange', price: '$3.400' },
  { name: 'Clericó blanco', price: '$3.200' },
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

          {/* QR menu preview */}
          <div
            className="bg-card border border-border rounded-2xl overflow-hidden"
            role="img"
            aria-label="Vista previa de la carta pública de Tano"
          >
            {/* Tabs */}
            <div className="flex border-b border-border bg-background">
              <div className="px-4 py-2.5 text-xs font-medium text-primary border-b-2 border-primary">
                Carta QR
              </div>
              <div className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                Pedido web
              </div>
            </div>

            {/* Content */}
            <div className="p-5 flex flex-col gap-3" aria-hidden>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-foreground">Bar La Esquina</span>
                <span className="text-[11px] font-medium text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  ● Abierto
                </span>
              </div>

              <div className="flex gap-1.5">
                {['Bebidas', 'Cócteles', 'Comidas'].map((cat, i) => (
                  <span
                    key={cat}
                    className={`text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                      i === 0
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    {cat}
                  </span>
                ))}
              </div>

              <div className="flex flex-col gap-1.5">
                {menuItems.map(({ name, price }) => (
                  <div
                    key={name}
                    className="flex items-center justify-between px-3 py-2.5 bg-muted/50 rounded-lg"
                  >
                    <span className="text-sm text-foreground">{name}</span>
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-muted-foreground tabular-nums">{price}</span>
                      <button
                        className="w-6 h-6 bg-primary rounded-md flex items-center justify-center shrink-0"
                        aria-label={`Agregar ${name}`}
                      >
                        <Plus className="w-3 h-3 text-primary-foreground" strokeWidth={2.5} aria-hidden />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Text */}
          <div>
            <p className="text-xs font-medium text-primary uppercase tracking-widest mb-4">
              Canales propios
            </p>
            <h2
              id="canales-heading"
              className="text-3xl md:text-4xl font-medium tracking-tight text-foreground mb-4"
            >
              Vendé por tus canales, sin pagar comisiones
            </h2>
            <p className="text-muted-foreground leading-relaxed mb-8">
              Tano te da tu carta digital y tu canal de pedidos web. Los pedidos llegan a tu WhatsApp y al sistema. Sin intermediarios.
            </p>

            <ul className="flex flex-col gap-5" role="list">
              {channels.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-[17px] h-[17px] text-primary" strokeWidth={1.8} aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground mb-0.5">{title}</p>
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
