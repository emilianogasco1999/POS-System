'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { formatARS } from '@/core/store/pos.store';

interface PublicProduct {
  id: number;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
}

interface PublicCategory {
  id: number;
  name: string;
  products: PublicProduct[];
}

interface PublicMenu {
  business: { name: string; slug: string; canOrder: boolean; whatsappNumber?: string };
  categories: PublicCategory[];
}

type State = { kind: 'loading' } | { kind: 'not-found' } | { kind: 'error' } | { kind: 'ready'; menu: PublicMenu };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Public menu: no session, no PosShell. Plain fetch so the apiClient 401 redirect never applies. */
export default function PublicMenuPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let ignore = false;
    fetch(`${API_URL}/api/public/menu/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (ignore) return;
        if (res.status === 404) return setState({ kind: 'not-found' });
        if (!res.ok) return setState({ kind: 'error' });
        const body = (await res.json()) as { data: PublicMenu };
        if (!ignore) setState({ kind: 'ready', menu: body.data });
      })
      .catch(() => {
        if (!ignore) setState({ kind: 'error' });
      });
    return () => {
      ignore = true;
    };
  }, [slug]);

  if (state.kind === 'loading') {
    return <Centered>Cargando la carta…</Centered>;
  }
  if (state.kind === 'not-found') {
    return (
      <Centered>
        <h1 className="text-xl font-bold">No encontramos esta carta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Revisá el enlace o pedile al local que te comparta el QR de nuevo.
        </p>
      </Centered>
    );
  }
  if (state.kind === 'error') {
    return (
      <Centered>
        <h1 className="text-xl font-bold">No pudimos cargar la carta</h1>
        <p className="mt-2 text-sm text-muted-foreground">Intentá de nuevo en unos minutos.</p>
      </Centered>
    );
  }

  const { business, categories } = state.menu;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-4 py-4">
        <h1 className="text-lg font-bold tracking-tight">{business.name}</h1>
        {!business.canOrder && (
          <p className="mt-0.5 text-xs text-muted-foreground">Este local todavía no recibe pedidos por la carta.</p>
        )}
      </header>

      <main className="mx-auto max-w-2xl space-y-8 px-4 py-6">
        {categories.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">La carta todavía no tiene productos.</p>
        )}
        {categories.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <h2 id={`cat-${category.id}`} className="mb-3 text-base font-bold">
              {category.name}
            </h2>
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
              {category.products.map((product) => (
                <li key={product.id} className="flex items-start gap-3 p-3">
                  {product.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-16 w-16 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{product.name}</p>
                    {product.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{product.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <span className="text-sm font-semibold tabular-nums">{formatARS(product.price)}</span>
                    {/* T3: "Agregar" button and cart go here (only when business.canOrder). */}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      {/* T3: floating cart bar and checkout sheet mount here. */}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center text-foreground">
      {children}
    </div>
  );
}
