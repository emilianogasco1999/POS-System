import Link from 'next/link';
import { ChevronDown, CalendarDays } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from 'cn';

export function LandingHero() {
  return (
    <section
      className="min-h-svh pt-14 flex flex-col relative overflow-hidden"
      aria-label="Inicio"
    >
      {/* Warm ambient — bar overhead light */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-[480px]"
        style={{
          background:
            'radial-gradient(ellipse 60% 40% at 50% -10%, color-mix(in oklab, var(--primary) 12%, transparent) 0%, transparent 70%)',
        }}
        aria-hidden
      />

      {/* Headline block */}
      <div className="relative flex-1 flex flex-col items-center text-center px-6 pt-20 md:pt-24 pb-0 max-w-3xl mx-auto w-full">
        <p className="text-xs font-medium text-primary uppercase tracking-widest mb-5">
          POS Web para bares y restaurantes
        </p>

        <h1 className="text-[clamp(2.5rem,6vw,4rem)] font-medium leading-[1.04] tracking-[-0.025em] text-foreground mb-6">
          Tomá pedidos.<br />
          Cerrá la caja.<br />
          <span className="text-primary">Vendé sin comisiones.</span>
        </h1>

        <p className="text-lg text-muted-foreground leading-relaxed max-w-[500px] mb-10">
          Tano organiza la operación diaria de tu bar: pedidos, cobros, caja y tu propia carta QR — todo desde el navegador.
        </p>

        <div className="flex flex-wrap gap-3 justify-center mb-20">
          <Link href="#contacto" className={cn(buttonVariants({ size: 'lg' }), 'gap-2')}>
            <CalendarDays className="w-4 h-4" aria-hidden />
            Pedir demo gratis
          </Link>
          <Link href="#planes" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }), 'gap-2')}>
            Ver planes y precios
            <ChevronDown className="w-4 h-4" aria-hidden />
          </Link>
        </div>
      </div>

      {/* POS Preview */}
      <div className="relative w-full max-w-[1100px] mx-auto px-6">
        {/* Fade-out gradient at the bottom */}
        <div
          className="pointer-events-none absolute bottom-0 left-0 right-0 h-40 z-10 bg-gradient-to-t from-background to-transparent"
          aria-hidden
        />

        <div
          className="bg-card border border-border border-b-0 rounded-t-2xl overflow-hidden"
          style={{ boxShadow: '0 -4px 48px rgba(0,0,0,0.3)' }}
          role="img"
          aria-label="Vista previa del sistema POS de Tano"
        >
          {/* Topbar */}
          <div className="h-11 bg-card border-b border-border flex items-center px-4 gap-3">
            <div className="flex gap-1.5" aria-hidden>
              <span className="w-2.5 h-2.5 rounded-full bg-muted" />
              <span className="w-2.5 h-2.5 rounded-full bg-muted" />
              <span className="w-2.5 h-2.5 rounded-full bg-muted" />
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Tano — Barra principal · Turno abierto
            </span>
            <span className="ml-auto text-[11px] font-medium text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
              ● Activo
            </span>
          </div>

          {/* Body */}
          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr_280px] min-h-[340px]">
            {/* Sidebar — hidden on mobile */}
            <aside className="hidden md:block bg-background border-r border-border py-4" aria-hidden>
              <div className="px-3 mb-6">
                <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-widest px-1 mb-1">POS</div>
                <div className="flex items-center gap-2 px-2 py-[7px] rounded-lg bg-muted text-foreground text-[13px] font-medium">
                  <div className="w-[15px] h-[15px] shrink-0">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-full h-full text-primary"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
                  </div>
                  Venta rápida
                </div>
                <div className="flex items-center gap-2 px-2 py-[7px] text-muted-foreground text-[13px]">
                  <div className="w-[15px] h-[15px] shrink-0">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-full h-full"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
                  </div>
                  Pedidos web
                </div>
              </div>
              <div className="px-3">
                <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-widest px-1 mb-1">Gestión</div>
                {['Productos', 'Caja', 'Reportes'].map((item) => (
                  <div key={item} className="flex items-center gap-2 px-2 py-[7px] text-muted-foreground text-[13px]">
                    <div className="w-[15px] h-[15px] shrink-0 bg-muted rounded-sm" />
                    {item}
                  </div>
                ))}
              </div>
            </aside>

            {/* Product grid */}
            <main className="p-4 flex flex-col gap-4" aria-hidden>
              <div className="flex gap-1.5 flex-wrap">
                {['Bebidas', 'Cócteles', 'Comidas', 'Postres'].map((cat, i) => (
                  <button
                    key={cat}
                    className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                      i === 0
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'border-border text-muted-foreground bg-transparent'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {[
                  { name: 'Fernet y Coca', price: '$2.800' },
                  { name: 'Clericó blanco', price: '$3.200' },
                  { name: 'Cerveza Quilmes', price: '$2.100' },
                  { name: 'Agua mineral', price: '$900' },
                  { name: 'Campari Orange', price: '$3.400' },
                  { name: 'Gancia y sprite', price: '$2.600' },
                  { name: 'Vino tinto copa', price: '$2.900' },
                  { name: 'Jugo de naranja', price: '$1.200' },
                ].map(({ name, price }) => (
                  <div
                    key={name}
                    className="bg-card border border-border rounded-[10px] p-3 hover:bg-muted transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-medium text-foreground mb-1">{name}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">{price}</div>
                  </div>
                ))}
              </div>
            </main>

            {/* Cart — hidden on mobile */}
            <aside className="hidden md:flex flex-col border-l border-border" aria-hidden>
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <span className="text-sm font-medium text-foreground">Carrito</span>
                <span className="text-xs text-muted-foreground">3 ítems</span>
              </div>
              <div className="flex-1 p-3 flex flex-col gap-1">
                <div className="flex items-center justify-between px-3 py-2 bg-primary/10 rounded-lg">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-primary w-4 text-center tabular-nums">2</span>
                    <span className="text-xs text-foreground">Fernet y Coca</span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">$5.600</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground w-4 text-center tabular-nums">1</span>
                    <span className="text-xs text-foreground">Campari Orange</span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">$3.400</span>
                </div>
              </div>
              <div className="p-3 border-t border-border">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs text-muted-foreground">Total</span>
                  <span className="text-sm font-semibold text-foreground tabular-nums">$9.000</span>
                </div>
                <button className="w-full py-2.5 bg-primary text-primary-foreground text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors">
                  Cobrar
                </button>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
