import Link from 'next/link';
import {
  Armchair,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  CupSoda,
  Inbox,
  Settings,
  Store,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { CartLine } from '@/components/pos/cart-line';
import { ProductTile } from '@/components/pos/product-tile';
import { formatARS } from '@/lib/format';
import { cn } from 'cn';

const NAV_PREVIEW: {
  label: string;
  items: { label: string; icon: typeof Store; active?: boolean }[];
}[] = [
  {
    label: 'Operación',
    items: [
      { label: 'Caja', icon: Store, active: true },
      { label: 'Pedidos web', icon: Inbox },
      { label: 'Turnos', icon: ClipboardList },
      { label: 'Cajas', icon: Armchair },
    ],
  },
  {
    label: 'Catálogo',
    items: [{ label: 'Productos', icon: CupSoda }],
  },
  {
    label: 'Gestión',
    items: [
      { label: 'Reportes', icon: BarChart3 },
      { label: 'Configuración', icon: Settings },
    ],
  },
];

const PRODUCTS = [
  { name: 'Fernet con Coca', price: 9500, quantity: 2 },
  { name: 'Pinta IPA', price: 7500 },
  { name: 'Aperol Spritz', price: 11000, quantity: 1 },
  { name: 'Gin Tonic', price: 10500 },
  { name: 'Porrón Quilmes', price: 4800 },
  { name: 'Campari con naranja', price: 9000 },
] as { name: string; price: number; quantity?: number }[];

const ORDER_ITEMS = PRODUCTS.reduce((n, p) => n + (p.quantity ?? 0), 0);
const ORDER_TOTAL = PRODUCTS.reduce((t, p) => t + p.price * (p.quantity ?? 0), 0);

export function LandingHero() {
  return (
    <section
      className="min-h-svh pt-14 flex flex-col relative overflow-hidden"
      aria-label="Inicio"
    >
      {/* Headline block */}
      <div className="relative flex-1 flex flex-col items-center text-center px-6 pt-20 md:pt-24 pb-0 max-w-3xl mx-auto w-full">
        <p className="text-sm font-medium text-muted-foreground mb-5">
          POS Web para bares y restaurantes
        </p>

        <h1 className="text-[clamp(2.5rem,6vw,4rem)] font-medium leading-[1.04] tracking-[-0.025em] text-foreground mb-6">
          Tomá pedidos.<br />
          Cerrá la caja.<br />
          <span className="text-primary-ink">Vendé sin comisiones.</span>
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

      {/* POS preview: same shell, tiles and order lines as the real cashier screen */}
      <div className="relative mx-auto w-full max-w-[1100px] px-6">
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-40 bg-gradient-to-t from-background to-transparent"
          aria-hidden
        />

        <div
          className="overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card"
          role="img"
          aria-label="Vista previa de la pantalla de caja de Tano"
        >
          <div className="grid min-h-[420px] grid-cols-1 md:grid-cols-[200px_1fr_300px]" aria-hidden>
            <aside className="hidden border-r border-border p-3 md:block">
              <div className="mb-4 flex items-center gap-2 px-2 py-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
                  T
                </div>
                <span className="text-sm font-semibold">Tano</span>
              </div>
              {NAV_PREVIEW.map((group) => (
                <div key={group.label} className="mb-3">
                  <p className="px-2 pb-1 text-xs text-faint">{group.label}</p>
                  {group.items.map(({ label, icon: Icon, active }) => (
                    <div
                      key={label}
                      className={cn(
                        'flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm',
                        active ? 'bg-secondary font-medium text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      <Icon className={cn('size-4', active && 'text-primary-ink')} strokeWidth={1.5} />
                      {label}
                    </div>
                  ))}
                </div>
              ))}
            </aside>

            <div className="flex min-w-0 flex-col">
              <div className="flex h-14 items-center gap-3 border-b border-border px-4">
                <span className="text-base font-semibold">Caja</span>
                <Badge variant="success">Barra Principal · Turno #184</Badge>
              </div>
              <div className="grid grid-cols-2 content-start gap-3 p-4 lg:grid-cols-3">
                {PRODUCTS.map((p) => (
                  <ProductTile key={p.name} name={p.name} price={p.price} quantity={p.quantity} />
                ))}
              </div>
            </div>

            <aside className="hidden flex-col border-l border-border md:flex">
              <div className="border-b border-border px-5 py-4">
                <p className="text-base font-semibold">Orden actual</p>
                <p className="text-xs text-muted-foreground">Barra Principal · Turno #184</p>
              </div>
              <div className="flex-1 space-y-3 p-5">
                {PRODUCTS.filter((p) => p.quantity).map((p) => (
                  <CartLine key={p.name} name={p.name} unitPrice={p.price} quantity={p.quantity!} />
                ))}
              </div>
              <div className="space-y-3 border-t border-border p-5">
                <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
                  <span className="text-sm text-muted-foreground">Total ({ORDER_ITEMS} ítems)</span>
                  <span className="text-xl font-semibold tabular-nums">{formatARS(ORDER_TOTAL)}</span>
                </div>
                <div className="flex h-12 items-center justify-center rounded-lg bg-primary text-base font-medium text-primary-foreground">
                  Cobrar {formatARS(ORDER_TOTAL)}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
