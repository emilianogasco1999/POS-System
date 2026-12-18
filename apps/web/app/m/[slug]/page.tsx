'use client';

import { MenuRow } from '@/components/menu/menu-row';
import { API_BASE_URL } from '@/core/api/base-url';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { createWebOrderSchema, type ManualPaymentMethod } from '@tano/shared';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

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

interface CartLine {
  product: PublicProduct;
  quantity: number;
  note: string;
}

type Fulfillment = 'pickup' | 'delivery';

const CHECKOUT_PAYMENT_METHODS: ReadonlyArray<{ id: ManualPaymentMethod; label: string }> = [
  { id: 'cash', label: 'Efectivo' },
  { id: 'transfer', label: 'Transferencia' },
  { id: 'qr', label: 'QR' },
  { id: 'card', label: 'Tarjeta' },
];

interface Confirmation {
  ticketNumber: number;
  whatsappUrl: string;
}

const API_URL = API_BASE_URL;

/** Public menu: no session, no PosShell. Plain fetch so the apiClient 401 redirect never applies. */
export default function PublicMenuPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [cart, setCart] = useState<CartLine[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const total = useMemo(() => cart.reduce((sum, l) => sum + l.product.price * l.quantity, 0), [cart]);
  const itemCount = useMemo(() => cart.reduce((sum, l) => sum + l.quantity, 0), [cart]);

  function addToCart(product: PublicProduct) {
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) => (l.product.id === product.id ? { ...l, quantity: Math.min(99, l.quantity + 1) } : l));
      }
      return [...prev, { product, quantity: 1, note: '' }];
    });
  }

  function changeQuantity(productId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (l.product.id === productId ? { ...l, quantity: Math.min(99, l.quantity + delta) } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  function changeNote(productId: number, note: string) {
    setCart((prev) => prev.map((l) => (l.product.id === productId ? { ...l, note } : l)));
  }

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
        <h1 className="text-xl font-semibold">No encontramos esta carta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Revisá el enlace o pedile al local que te comparta el QR de nuevo.
        </p>
      </Centered>
    );
  }
  if (state.kind === 'error') {
    return (
      <Centered>
        <h1 className="text-xl font-semibold">No pudimos cargar la carta</h1>
        <p className="mt-2 text-sm text-muted-foreground">Intentá de nuevo en unos minutos.</p>
      </Centered>
    );
  }

  const { business, categories } = state.menu;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-4 py-4">
        <h1 className="text-lg font-semibold">{business.name}</h1>
        {!business.canOrder && (
          <p className="mt-0.5 text-xs text-muted-foreground">Este bar todavía no recibe pedidos online</p>
        )}
      </header>

      <main className="mx-auto max-w-2xl space-y-8 px-4 py-6">
        {categories.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">La carta todavía no tiene productos.</p>
        )}
        {categories.map((category) => (
          <section key={category.id} aria-labelledby={`cat-${category.id}`}>
            <h2 id={`cat-${category.id}`} className="mb-3 text-base font-semibold">
              {category.name}
            </h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {category.products.map((product) => (
                <MenuRow
                  key={product.id}
                  name={product.name}
                  price={product.price}
                  description={product.description}
                  imageUrl={product.imageUrl}
                  readOnly={!business.canOrder}
                  onAdd={() => addToCart(product)}
                />
              ))}
            </ul>
          </section>
        ))}
      </main>

      {business.canOrder && confirmation === null && itemCount > 0 && !checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card p-3">
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground"
          >
            <span>Ver pedido ({itemCount})</span>
            <span className="tabular-nums">{formatARS(total)}</span>
          </button>
        </div>
      )}

      {business.canOrder && checkoutOpen && confirmation === null && (
        <CheckoutSheet
          slug={slug}
          cart={cart}
          total={total}
          onQuantity={changeQuantity}
          onNote={changeNote}
          onClose={() => setCheckoutOpen(false)}
          onPlaced={(result) => {
            setConfirmation(result);
            setCart([]);
            setCheckoutOpen(false);
          }}
        />
      )}

      {confirmation && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 text-center">
            <h2 className="text-lg font-semibold">Pedido #{confirmation.ticketNumber} registrado</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Enviá el mensaje por WhatsApp para que el bar lo confirme.
            </p>
            <a
              href={confirmation.whatsappUrl}
              className="mt-4 block rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground"
            >
              Abrir WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="mt-2 w-full rounded-lg px-4 py-2 text-sm text-muted-foreground"
            >
              Volver a la carta
            </button>
          </div>
        </div>
      )}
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

interface CheckoutSheetProps {
  slug: string;
  cart: CartLine[];
  total: number;
  onQuantity: (productId: number, delta: number) => void;
  onNote: (productId: number, note: string) => void;
  onClose: () => void;
  onPlaced: (result: Confirmation) => void;
}

function CheckoutSheet({ slug, cart, total, onQuantity, onNote, onClose, onPlaced }: CheckoutSheetProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillment, setFulfillment] = useState<Fulfillment>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ManualPaymentMethod>('cash');
  const [cashPaidWith, setCashPaidWith] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const parsedCashPaidWith = cashPaidWith.trim() !== '' ? Number.parseFloat(cashPaidWith) : null;
  const validCashPaidWith =
    paymentMethod === 'cash' && parsedCashPaidWith !== null && Number.isFinite(parsedCashPaidWith) && parsedCashPaidWith >= total;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    if (paymentMethod === 'cash' && parsedCashPaidWith !== null) {
      if (!Number.isFinite(parsedCashPaidWith) || parsedCashPaidWith < total) {
        setErrors({ cashPaidWith: `Ingresá un monto igual o mayor a ${formatARS(total)}` });
        return;
      }
    }

    const payload = {
      customerName,
      customerPhone,
      fulfillment,
      paymentMethod,
      ...(paymentMethod === 'cash' && parsedCashPaidWith !== null ? { cashPaidWith: parsedCashPaidWith } : {}),
      ...(fulfillment === 'delivery' && { deliveryAddress }),
      ...(customerNote.trim() && { customerNote }),
      items: cart.map((l) => ({
        productId: l.product.id,
        quantity: l.quantity,
        ...(l.note.trim() && { note: l.note }),
      })),
    };

    const parsed = createWebOrderSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = fieldMessage(key, issue.message);
      }
      setErrors(next);
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/public/menu/${encodeURIComponent(slug)}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (res.status === 201) {
        const body = (await res.json()) as { data: { ticketNumber: number; whatsappUrl: string } };
        onPlaced({ ticketNumber: body.data.ticketNumber, whatsappUrl: body.data.whatsappUrl });
        // Same-tab navigation avoids popup blockers; the confirmation keeps a manual link as fallback.
        window.location.href = body.data.whatsappUrl;
        return;
      }
      const errBody = (await res.json().catch(() => null)) as { code?: string } | null;
      if (res.status === 409 && errBody?.code === 'ORDERING_DISABLED') {
        setSubmitError('Este bar todavía no recibe pedidos online');
      } else if (res.status === 400) {
        setSubmitError('Algún producto ya no está disponible. Revisá tu pedido e intentá de nuevo.');
      } else {
        setSubmitError('No pudimos enviar tu pedido. Intentá de nuevo en unos minutos.');
      }
    } catch {
      setSubmitError('No pudimos enviar tu pedido. Revisá tu conexión e intentá de nuevo.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm';

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl bg-card p-4 sm:rounded-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Tu pedido</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted-foreground">
            Cerrar
          </button>
        </div>

        {cart.length === 0 && <p className="text-sm text-muted-foreground">Tu pedido está vacío.</p>}
        <ul className="space-y-3">
          {cart.map((line) => (
            <li key={line.product.id} className="space-y-1.5 rounded-xl border border-border p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{line.product.name}</span>
                <span className="text-sm tabular-nums">{formatARS(line.product.price * line.quantity)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Quitar uno de ${line.product.name}`}
                  onClick={() => onQuantity(line.product.id, -1)}
                  className="h-8 w-8 rounded-lg border border-border text-base"
                >
                  −
                </button>
                <span className="w-6 text-center text-sm tabular-nums">{line.quantity}</span>
                <button
                  type="button"
                  aria-label={`Agregar uno de ${line.product.name}`}
                  onClick={() => onQuantity(line.product.id, 1)}
                  className="h-8 w-8 rounded-lg border border-border text-base"
                >
                  +
                </button>
                <input
                  type="text"
                  value={line.note}
                  maxLength={255}
                  onChange={(e) => onNote(line.product.id, e.target.value)}
                  placeholder="Nota (ej: sin hielo)"
                  className={`${inputClass} flex-1`}
                />
              </div>
            </li>
          ))}
        </ul>
        {errors.items && <p className="text-xs text-destructive">{errors.items}</p>}

        <div className="flex items-center justify-between border-t border-border pt-3 text-sm font-medium">
          <span>Total</span>
          <span className="tabular-nums">{formatARS(total)}</span>
        </div>

        <div className="space-y-3">
          <Field label="Nombre" error={errors.customerName}>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              autoComplete="name"
              className={inputClass}
            />
          </Field>
          <Field label="Teléfono" error={errors.customerPhone}>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              autoComplete="tel"
              className={inputClass}
            />
          </Field>
          <fieldset className="flex gap-2">
            {(['pickup', 'delivery'] as const).map((mode) => (
              <label
                key={mode}
                className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium ${
                  fulfillment === mode ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                }`}
              >
                <input
                  type="radio"
                  name="fulfillment"
                  value={mode}
                  checked={fulfillment === mode}
                  onChange={() => setFulfillment(mode)}
                  className="sr-only"
                />
                {mode === 'pickup' ? 'Retiro' : 'Delivery'}
              </label>
            ))}
          </fieldset>
          {fulfillment === 'delivery' && (
            <Field label="Dirección" error={errors.deliveryAddress}>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                autoComplete="street-address"
                className={inputClass}
              />
            </Field>
          )}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium text-muted-foreground">¿Cómo vas a pagar?</legend>
            <div className="grid grid-cols-2 gap-2">
              {CHECKOUT_PAYMENT_METHODS.map((option) => (
                <label
                  key={option.id}
                  className={cn(
                    'cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium transition-colors',
                    paymentMethod === option.id
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border hover:bg-secondary/60',
                  )}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={option.id}
                    checked={paymentMethod === option.id}
                    onChange={() => {
                      setPaymentMethod(option.id);
                      if (option.id !== 'cash') setCashPaidWith('');
                    }}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          {paymentMethod === 'cash' && (
            <Field label="¿Con cuánto abonás? (opcional, para calcular el vuelto)" error={errors.cashPaidWith}>
              <input
                type="number"
                min={0}
                step="any"
                value={cashPaidWith}
                onChange={(e) => setCashPaidWith(e.target.value)}
                placeholder={`Ej: ${Math.ceil(total / 1000) * 1000 || 1000}`}
                className={inputClass}
              />
              {validCashPaidWith && parsedCashPaidWith !== null && (
                <span className="block text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {parsedCashPaidWith === total
                    ? 'Abonás el importe justo'
                    : `Vuelto a preparar: ${formatARS(parsedCashPaidWith - total)}`}
                </span>
              )}
            </Field>
          )}
          <Field label="Nota del pedido (opcional)" error={errors.customerNote}>
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              maxLength={255}
              className={inputClass}
            />
          </Field>
        </div>

        {submitError && <p className="text-sm text-destructive">{submitError}</p>}

        <button
          type="submit"
          disabled={submitting || cart.length === 0}
          className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {submitting ? 'Enviando…' : 'Confirmar y enviar por WhatsApp'}
        </button>
      </form>
    </div>
  );
}

/** Maps the shared schema's English messages to the Spanish copy of the app. */
function fieldMessage(field: string, message: string): string {
  if (field === 'deliveryAddress') return 'Ingresá la dirección de entrega';
  if (field === 'customerName') return 'Ingresá tu nombre (mínimo 2 caracteres)';
  if (field === 'customerPhone') return 'Ingresá un teléfono válido (solo números, espacios, + y -)';
  if (field === 'items') return 'Agregá al menos un producto';
  return message;
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </label>
  );
}
