'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { PaymentMethod, PinAuthorizationInput } from '@tano/shared';
import {
  ArrowLeftRight,
  Ban,
  Banknote,
  CheckCircle2,
  CreditCard,
  CupSoda,
  History,
  Minus,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { MpQrDialog, type MpQrPaidInfo } from '@/components/pos/mp-qr-dialog';
import { PinOverrideDialog } from '@/components/pos/pin-override-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';
import {
  cancelPayment,
  createMpQr,
  errorCode,
  errorText,
  fetchMpEnabled,
  getPayment,
  type MpPayment,
} from '@/core/api/payments';
import { formatARS, usePosStore } from '@/core/store/pos.store';
import {
  ThermalReceipt,
  type PrintableOrder,
} from '@/features/orders/presentation/components/thermal-receipt';
import { cn } from '@/lib/utils';

interface ProductOption {
  id: number;
  name: string;
  description: string | null;
  price: string | number;
  isAvailable: boolean;
}

const PAYMENT_METHODS: Array<{
  id: PaymentMethod;
  label: string;
  icon: typeof Banknote;
}> = [
  { id: 'cash', label: 'Efectivo', icon: Banknote },
  { id: 'transfer', label: 'Transf.', icon: ArrowLeftRight },
  { id: 'card', label: 'Tarjeta', icon: CreditCard },
  { id: 'qr', label: 'Pago QR', icon: QrCode },
];

const MP_QR_METHOD = { id: 'mp_qr' as PaymentMethod, label: 'QR Mercado Pago', icon: QrCode };

/** Sale created with mp_qr that is still open (not paid). */
interface PendingMpSale {
  order: PrintableOrder;
  total: number;
  payment: MpPayment | null;
}

function getGridColumns(gridEl: HTMLDivElement | null): number {
  if (!gridEl) return 2;
  const cols = window.getComputedStyle(gridEl).gridTemplateColumns.split(' ').length;
  return Math.max(1, cols);
}

export default function PosPage() {
  const { shift, cart, addToCart, updateQty, updateNote, clearCart } = usePosStore();

  const [products, setProducts] = useState<ProductOption[]>([]);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [payOpen, setPayOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [payZone, setPayZone] = useState<'methods' | 'cashInput' | 'quickBills'>('methods');
  const [quickBillIdx, setQuickBillIdx] = useState(0);
  const [cashInput, setCashInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<PrintableOrder | null>(null);
  const [lastCashReceived, setLastCashReceived] = useState<number | undefined>(undefined);
  const [recentOpen, setRecentOpen] = useState(false);
  const [recentOrders, setRecentOrders] = useState<PrintableOrder[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [voidTarget, setVoidTarget] = useState<PrintableOrder | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [pinOverrideOpen, setPinOverrideOpen] = useState(false);
  const [mpEnabled, setMpEnabled] = useState(false);
  const [pendingMp, setPendingMp] = useState<PendingMpSale | null>(null);
  const [mpOpen, setMpOpen] = useState(false);
  // QR creation lives at page level so closing and reopening the dialog never POSTs twice.
  const [mpCreating, setMpCreating] = useState(false);
  const [mpCreateError, setMpCreateError] = useState<string | null>(null);
  const mpCreatingRef = useRef(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cashInputRef = useRef<HTMLInputElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const loadMenu = useCallback(async () => {
    try {
      const res = await apiClient.get<{ data: ProductOption[] }>('/api/products?available=true');
      setProducts(res.data.data);
    } catch {
      toast.error('No se pudo cargar el menú de bebidas');
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    let ignore = false;
    void fetchMpEnabled().then((enabled) => {
      if (!ignore) setMpEnabled(enabled);
    });
    return () => {
      ignore = true;
    };
  }, []);

  const paymentMethods = useMemo(
    () => (mpEnabled ? [...PAYMENT_METHODS, MP_QR_METHOD] : PAYMENT_METHODS),
    [mpEnabled],
  );

  const filteredProducts = useMemo(
    () => products.filter((d) => d.name.toLowerCase().includes(search.toLowerCase())),
    [products, search],
  );

  // Keep focusedIndex in bounds when filtering
  useEffect(() => {
    setFocusedIndex((prev) => {
      if (filteredProducts.length === 0) return 0;
      return Math.min(prev, filteredProducts.length - 1);
    });
  }, [filteredProducts.length]);

  const total = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const totalQty = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cashReceived = Number.parseFloat(cashInput) || 0;
  const change = Math.max(0, cashReceived - total);
  const insufficientCash = paymentMethod === 'cash' && cashReceived < total;

  const openPaymentModal = useCallback(() => {
    if (!shift) {
      toast.error('Primero abrí un turno en Cajas');
      return;
    }
    if (cart.length === 0) {
      toast.error('Agregá al menos un producto al carrito');
      return;
    }
    setCashInput(String(total));
    setPayZone('methods');
    setQuickBillIdx(0);
    setPayOpen(true);
  }, [cart.length, shift, total]);

  const handleConfirmOrder = useCallback(async () => {
    if (!shift || cart.length === 0 || submitting) return;
    if (paymentMethod === 'cash' && cashReceived < total) {
      toast.error('El efectivo recibido es menor al total');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post<{ data: PrintableOrder }>('/api/orders', {
        cashRegisterId: shift.cashRegisterId,
        cashShiftId: shift.id,
        paymentMethod,
        items: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          ...(c.note?.trim() ? { note: c.note.trim() } : {}),
        })),
      });
      if (paymentMethod === 'mp_qr') {
        // The sale is open until Mercado Pago approves it; the dialog generates the QR.
        setPendingMp({ order: res.data.data, total, payment: null });
        setMpOpen(true);
        setPayOpen(false);
        clearCart();
        return;
      }
      setLastCashReceived(paymentMethod === 'cash' ? cashReceived : undefined);
      setCompletedOrder(res.data.data);
      setPayOpen(false);
      clearCart();
      toast.success(`Venta registrada · Ticket #${res.data.data.ticketNumber}`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'No se pudo registrar la venta';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }, [cart, cashReceived, clearCart, paymentMethod, shift, submitting, total]);

  const handleMpPaid = useCallback(
    (info: MpQrPaidInfo) => {
      if (!pendingMp) return;
      setLastCashReceived(info.cashReceived);
      setCompletedOrder({
        ...pendingMp.order,
        // The thermal receipt only knows the manual methods; Mercado Pago prints as a QR payment.
        paymentMethod: info.method === 'mp_qr' ? 'qr' : (info.method as PrintableOrder['paymentMethod']),
        status: 'paid',
      });
      setPendingMp(null);
      setMpOpen(false);
      toast.success(`Venta cobrada · Ticket #${pendingMp.order.ticketNumber}`);
    },
    [pendingMp],
  );

  // Banner shortcut: cancel the pending QR attempt, then pick another method in the dialog.
  const chargePendingWithOtherMethod = async () => {
    const payment = pendingMp?.payment;
    if (payment?.status === 'pending') {
      try {
        const result = await cancelPayment(payment.id);
        setPendingMp((cur) => (cur ? { ...cur, payment: result } : cur));
        if (result.status === 'approved') {
          handleMpPaid({ method: 'mp_qr' });
          return;
        }
      } catch (err) {
        toast.error(errorText(err, 'No se pudo cancelar el intento'));
        return;
      }
    }
    setMpOpen(true);
  };

  const generateMpQr = useCallback(async (orderId: number) => {
    if (mpCreatingRef.current) return;
    mpCreatingRef.current = true;
    setMpCreating(true);
    setMpCreateError(null);
    try {
      const payment = await createMpQr(orderId);
      setPendingMp((cur) => (cur && cur.order.id === orderId ? { ...cur, payment } : cur));
    } catch (err) {
      if (errorCode(err) === 'PAYMENT_ALREADY_APPROVED') {
        // The buyer paid before a new QR was needed: resolved by the polling below on the next tick.
        setMpCreateError('El pago ya fue aprobado. Actualizando la venta…');
      } else {
        setMpCreateError(
          errorCode(err) === 'MP_NOT_LINKED'
            ? 'Mercado Pago no está vinculado. Cobrá con otro medio.'
            : errorText(err, 'No se pudo generar el QR'),
        );
      }
    } finally {
      mpCreatingRef.current = false;
      setMpCreating(false);
    }
  }, []);

  // Single poller of the pending QR attempt (every 3 s, sequential), alive while the sale is pending
  // even with the dialog closed, so an approval by webhook resolves the banner and offers the ticket.
  const handleMpPaidRef = useRef(handleMpPaid);
  useEffect(() => {
    handleMpPaidRef.current = handleMpPaid;
  });
  const pendingPaymentId = pendingMp?.payment?.id;
  const pendingPaymentStatus = pendingMp?.payment?.status;
  useEffect(() => {
    if (pendingPaymentId === undefined || pendingPaymentStatus !== 'pending') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const next = await getPayment(pendingPaymentId);
        if (stopped) return;
        if (next.status !== 'pending') {
          setPendingMp((cur) => (cur ? { ...cur, payment: next } : cur));
          if (next.status === 'approved') {
            toast.success('Pago aprobado');
            handleMpPaidRef.current({ method: 'mp_qr' });
          }
          return;
        }
      } catch {
        // Transient error: keep polling.
      }
      if (!stopped) timer = setTimeout(() => void tick(), 3000);
    };
    timer = setTimeout(() => void tick(), 3000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [pendingPaymentId, pendingPaymentStatus]);

  const loadRecentOrders = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const res = await apiClient.get<{ data: PrintableOrder[] }>('/api/orders');
      setRecentOrders(res.data.data);
    } catch {
      toast.error('No se pudieron cargar las ventas');
    } finally {
      setLoadingRecent(false);
    }
  }, []);

  const submitVoidOrder = async (authorization?: PinAuthorizationInput) => {
    if (!voidTarget) return;
    setVoidSubmitting(true);
    try {
      await apiClient.post(`/api/orders/${voidTarget.id}/void`, {
        ...(voidReason.trim() ? { reason: voidReason.trim() } : {}),
        ...(authorization ? { authorization } : {}),
      });
      toast.success(`Ticket #${voidTarget.ticketNumber} anulado`);
      setVoidTarget(null);
      setVoidReason('');
      await loadRecentOrders();
    } catch (err: unknown) {
      const errData = (err as { response?: { status?: number; data?: { code?: string; error?: string } } })
        ?.response;
      if (!authorization && errData?.status === 403 && errData?.data?.code === 'PERMISSION_REQUIRED') {
        setPinOverrideOpen(true);
        return;
      }
      if (authorization) {
        throw err;
      }
      toast.error(errData?.data?.error ?? 'No se pudo anular la venta');
    } finally {
      setVoidSubmitting(false);
    }
  };

  // Global keyboard controls for /pos
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // The Mercado Pago dialog owns the keyboard while open.
      if (mpOpen) return;

      // Ctrl + Enter -> open payment modal OR confirm payment if already open
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        if (completedOrder) {
          window.print();
          return;
        }
        if (payOpen) {
          void handleConfirmOrder();
        } else {
          openPaymentModal();
        }
        return;
      }

      // Arrow navigation inside the open Payment Modal
      if (payOpen) {
        const quickBills = [total, 10000, 20000, 50000];
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (paymentMethod !== 'cash') return;
          e.preventDefault();
          const zones: Array<'methods' | 'cashInput' | 'quickBills'> = [
            'methods',
            'cashInput',
            'quickBills',
          ];
          const curIdx = zones.indexOf(payZone);
          const nextIdx =
            e.key === 'ArrowDown'
              ? Math.min(zones.length - 1, curIdx + 1)
              : Math.max(0, curIdx - 1);
          const nextZone = zones[nextIdx] ?? 'methods';
          setPayZone(nextZone);
          if (nextZone === 'cashInput') {
            requestAnimationFrame(() => {
              cashInputRef.current?.focus();
              cashInputRef.current?.select();
            });
          } else {
            cashInputRef.current?.blur();
          }
          return;
        }

        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          if (payZone === 'cashInput') return;
          e.preventDefault();
          if (payZone === 'methods') {
            cashInputRef.current?.blur();
            const cur = paymentMethods.findIndex((m) => m.id === paymentMethod);
            const next =
              e.key === 'ArrowRight'
                ? (cur + 1) % paymentMethods.length
                : (cur - 1 + paymentMethods.length) % paymentMethods.length;
            const nextMethod = paymentMethods[next];
            if (nextMethod) setPaymentMethod(nextMethod.id);
          } else if (payZone === 'quickBills') {
            const next =
              e.key === 'ArrowRight'
                ? (quickBillIdx + 1) % quickBills.length
                : (quickBillIdx - 1 + quickBills.length) % quickBills.length;
            setQuickBillIdx(next);
            const val = quickBills[next];
            if (val !== undefined) setCashInput(String(val));
          }
        }
        return;
      }

      // Skip grid navigation / type-to-search while success modal is open
      if (completedOrder) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const isInSearch = activeEl === searchInputRef.current;
      const isInOtherInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
        !isInSearch;
      if (isInOtherInput) return;

      // Escape -> clear search and exit input focus
      if (e.key === 'Escape') {
        if (search) setSearch('');
        if (isInSearch) searchInputRef.current?.blur();
        return;
      }

      // Arrow keys -> move selection across the menu grid
      if (
        e.key === 'ArrowRight' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp'
      ) {
        if (filteredProducts.length === 0) return;
        e.preventDefault();
        if (isInSearch) searchInputRef.current?.blur();

        const cols = getGridColumns(gridRef.current);
        setFocusedIndex((prev) => {
          let next = prev;
          if (e.key === 'ArrowRight') next = Math.min(filteredProducts.length - 1, prev + 1);
          if (e.key === 'ArrowLeft') next = Math.max(0, prev - 1);
          if (e.key === 'ArrowDown') next = Math.min(filteredProducts.length - 1, prev + cols);
          if (e.key === 'ArrowUp') next = Math.max(0, prev - cols);
          requestAnimationFrame(() => {
            cardRefs.current[next]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          });
          return next;
        });
        return;
      }

      // Space (outside search input) -> add currently focused product to cart
      if (e.key === ' ' && !isInSearch) {
        const product = filteredProducts[focusedIndex];
        if (!product) return;
        e.preventDefault();
        addToCart({
          productId: product.id,
          name: product.name,
          unitPrice: Number(product.price),
        });
        return;
      }

      // Enter inside search -> add focused product & clear search
      if (e.key === 'Enter' && isInSearch && filteredProducts[focusedIndex]) {
        const product = filteredProducts[focusedIndex];
        e.preventDefault();
        addToCart({
          productId: product.id,
          name: product.name,
          unitPrice: Number(product.price),
        });
        setSearch('');
        searchInputRef.current?.blur();
        return;
      }

      // Minus key (outside search) -> decrement focused product in cart
      if (e.key === '-' && !isInSearch) {
        const product = filteredProducts[focusedIndex];
        if (product) {
          e.preventDefault();
          updateQty(product.id, -1);
        }
        return;
      }

      // Type-to-search: any printable character (excluding Space) focuses search automatically
      if (
        !isInSearch &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1 &&
        e.key !== ' ' &&
        e.key !== '-'
      ) {
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    addToCart,
    completedOrder,
    filteredProducts,
    focusedIndex,
    handleConfirmOrder,
    mpOpen,
    openPaymentModal,
    payOpen,
    paymentMethods,
    payZone,
    paymentMethod,
    quickBillIdx,
    search,
    total,
    updateQty,
  ]);

  return (
    <PosShell
      title="Caja"
      fixedHeight
      rightSlot={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRecentOpen(true);
              void loadRecentOrders();
            }}
            className="rounded-xl gap-1.5"
          >
            <History className="h-4 w-4" />
            <span className="hidden sm:inline">Ventas</span>
          </Button>
          {!shift ? (
            <Link href="/cash-registers">
              <Button size="sm" className="rounded-xl">
                Abrir Turno
              </Button>
            </Link>
          ) : (
            <Link href="/cash-registers">
              <Button variant="outline" size="sm" className="rounded-xl">
                Cambiar Caja
              </Button>
            </Link>
          )}
        </div>
      }
    >
      <div className="grid h-full min-h-0 grid-cols-1 grid-rows-1 lg:grid-cols-12">
        {/* Left/Center: Menu Grid */}
        <section className="flex min-h-0 flex-col gap-5 p-4 pb-0 lg:col-span-8 lg:p-6 lg:pb-0">
          {!shift && (
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-bold">No tenés un turno de caja abierto</p>
                <p className="text-xs text-amber-800">
                  Seleccioná una caja en Cajas para abrir turno y poder emitir tickets.
                </p>
              </div>
              <Link href="/cash-registers">
                <Button size="sm" className="rounded-xl">
                  Ir a Cajas
                </Button>
              </Link>
            </div>
          )}

          {pendingMp && (
            <div
              role="status"
              className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-900 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-bold">
                  Venta pendiente de cobro #{pendingMp.order.ticketNumber}
                </p>
                <p className="text-xs">
                  {formatARS(pendingMp.total)} · QR Mercado Pago sin confirmar.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="rounded-xl"
                  onClick={() => setMpOpen(true)}
                >
                  Ver QR
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => void chargePendingWithOtherMethod()}
                >
                  Cobrar con otro medio
                </Button>
              </div>
            </div>
          )}

          {/* Search + Keyboard Hints */}
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Escribí para buscar bebida..."
                className="h-10 rounded-xl bg-card pl-9"
              />
            </div>

            <div className="hidden flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground xl:flex">
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono">↑↓←→</kbd>
              <span>Navegar</span>
              <kbd className="ml-1 rounded border border-border bg-card px-1.5 py-0.5 font-mono">Espacio</kbd>
              <span>Agregar</span>
              <kbd className="ml-1 rounded border border-border bg-card px-1.5 py-0.5 font-mono">Ctrl+Enter</kbd>
              <span>Cobrar</span>
            </div>
          </div>

          {/* Menu Cards */}
          <div
            ref={gridRef}
            className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-1 pb-24 sm:grid-cols-3 lg:pb-6 xl:grid-cols-4"
          >
            {filteredProducts.map((product, idx) => {
              const inCart = cart.find((c) => c.productId === product.id);
              const isFocused = idx === focusedIndex;
              return (
                <button
                  key={product.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setFocusedIndex(idx);
                    addToCart({
                      productId: product.id,
                      name: product.name,
                      unitPrice: Number(product.price),
                    });
                  }}
                  className={cn(
                    'flex flex-col justify-between gap-3 rounded-2xl border bg-card p-3.5 text-left transition-all hover:shadow-md active:scale-[0.98]',
                    inCart ? 'border-2 border-primary' : 'border-border',
                    isFocused && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                  )}
                >
                  <div className="flex h-24 w-full items-center justify-center rounded-xl bg-secondary">
                    <CupSoda className="h-9 w-9 text-primary" />
                  </div>
                  <div className="space-y-1">
                    <p className="line-clamp-2 text-sm font-semibold leading-snug">{product.name}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-sm font-bold text-primary">
                        {formatARS(Number(product.price))}
                      </span>
                      {inCart && (
                        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                          {inCart.quantity}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Desktop Checkout Panel */}
        <aside className="hidden min-h-0 flex-col border-l border-border bg-card lg:col-span-4 lg:flex">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-bold">Orden Actual</h2>
                <p className="text-xs text-muted-foreground">
                  {shift ? `${shift.cashRegisterName} · Turno #${shift.id}` : 'Sin turno abierto'}
                </p>
              </div>
              {cart.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clearCart} className="text-destructive">
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Vaciar
                </Button>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
              {cart.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center text-muted-foreground">
                  <ShoppingBag className="mb-2 h-8 w-8 opacity-40" />
                  <p className="text-sm font-medium">El carrito está vacío</p>
                  <p className="text-xs">Tocá una bebida o apretá Espacio para agregar.</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.productId}
                    className="space-y-2 rounded-xl border border-border p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatARS(item.unitPrice)} c/u
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, -1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-sm font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary hover:bg-border"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="w-20 text-right text-sm font-bold">
                        {formatARS(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                    <Input
                      value={item.note ?? ''}
                      onChange={(e) => updateNote(item.productId, e.target.value)}
                      maxLength={255}
                      placeholder="Nota (ej: sin cebolla)"
                      aria-label={`Nota para ${item.name}`}
                      className="h-8 text-xs"
                    />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="shrink-0 space-y-4 border-t border-border p-5">
            <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
              <span className="text-sm font-semibold">Total ({totalQty} ítems)</span>
              <span className="text-xl font-bold text-primary">{formatARS(total)}</span>
            </div>
            <Button
              onClick={openPaymentModal}
              disabled={cart.length === 0 || !shift}
              className="h-12 w-full rounded-xl text-base font-semibold"
            >
              Cobrar {formatARS(total)} (Ctrl+Enter)
            </Button>
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart CTA */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card p-3 lg:hidden print:hidden">
          <Button
            onClick={openPaymentModal}
            className="flex h-12 w-full items-center justify-between rounded-xl px-4 text-sm font-bold"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              Cobrar ({totalQty} ítems)
            </span>
            <span>{formatARS(total)} →</span>
          </Button>
        </div>
      )}

      {/* Modal/Drawer: Cobro con 4 Métodos (cash, transfer, card, qr) */}
      <ResponsiveDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        title="Cobrar Orden"
        description={`${shift?.cashRegisterName ?? ''} · Turno #${shift?.id ?? ''} · ${totalQty} ítems`}
        className="sm:max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-accent px-4 py-3">
            <span className="text-sm font-semibold">Total a cobrar</span>
            <span className="text-2xl font-bold text-primary">{formatARS(total)}</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Método de Pago</Label>
              <span className="text-[11px] text-muted-foreground">← → Elegir · ↑ ↓ Bajar</span>
            </div>
            <div
              className={cn(
                'grid grid-cols-2 gap-2 rounded-xl p-1 transition-all sm:grid-cols-4',
                payZone === 'methods' && 'ring-2 ring-primary/40',
              )}
            >
              {paymentMethods.map((pm) => {
                const Icon = pm.icon;
                const active = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      setPayZone('methods');
                      setPaymentMethod(pm.id);
                    }}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors',
                      active
                        ? 'border-primary bg-accent text-primary'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {pm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'cash' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="cash-received">Efectivo recibido (ARS)</Label>
                <Input
                  ref={cashInputRef}
                  id="cash-received"
                  type="number"
                  min={0}
                  value={cashInput}
                  onClick={() => setPayZone('cashInput')}
                  onChange={(e) => setCashInput(e.target.value)}
                  className={cn(
                    'h-11 text-lg font-bold',
                    payZone === 'cashInput' && 'ring-2 ring-primary/40',
                  )}
                />
              </div>

              <div
                className={cn(
                  'flex flex-wrap gap-2 rounded-xl p-1 transition-all',
                  payZone === 'quickBills' && 'ring-2 ring-primary/40',
                )}
              >
                {[
                  ['Exacto', total],
                  ['$10.000', 10000],
                  ['$20.000', 20000],
                  ['$50.000', 50000],
                ].map(([lbl, val], idx) => (
                  <button
                    key={String(lbl)}
                    type="button"
                    onClick={() => {
                      setPayZone('quickBills');
                      setQuickBillIdx(idx);
                      setCashInput(String(val));
                    }}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                      cashReceived === Number(val)
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'bg-secondary text-foreground hover:bg-border',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <span className="text-sm font-semibold">Vuelto a entregar</span>
                <span className="text-lg font-bold">{formatARS(change)}</span>
              </div>
            </div>
          )}

          <Button
            onClick={handleConfirmOrder}
            disabled={submitting || insufficientCash}
            className="h-12 w-full rounded-xl text-base font-semibold"
          >
            {submitting ? 'Registrando...' : 'Confirmar Cobro (Ctrl+Enter)'}
          </Button>
        </div>
      </ResponsiveDialog>

      {pendingMp && (
        <MpQrDialog
          open={mpOpen}
          orderId={pendingMp.order.id}
          amount={pendingMp.total}
          payment={pendingMp.payment}
          onPaymentChange={(payment) =>
            setPendingMp((cur) => (cur ? { ...cur, payment } : cur))
          }
          creating={mpCreating}
          createError={mpCreateError}
          onGenerate={() => void generateMpQr(pendingMp.order.id)}
          onPaid={handleMpPaid}
          onClose={() => setMpOpen(false)}
        />
      )}

      {/* Modal/Drawer: Venta Exitosa + Ticket Térmico 80mm Imprimible */}
      <ResponsiveDialog
        open={Boolean(completedOrder)}
        onOpenChange={(o) => !o && setCompletedOrder(null)}
        title="¡Venta Registrada!"
        description={`Ticket #${String(completedOrder?.ticketNumber ?? 0).padStart(6, '0')}`}
        centeredHeader
        headerIcon={
          <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" />
          </div>
        }
      >
        {completedOrder && (
          <div className="max-h-[50vh] overflow-y-auto py-1">
            <ThermalReceipt order={completedOrder} cashReceived={lastCashReceived} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-3">
          <Button
            variant="outline"
            onClick={() => window.print()}
            className="h-11 rounded-xl gap-2"
          >
            <Printer className="h-4 w-4" />
            Imprimir Ticket
          </Button>
          <Button onClick={() => setCompletedOrder(null)} className="h-11 rounded-xl">
            Nueva Venta
          </Button>
        </div>
      </ResponsiveDialog>

      {completedOrder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="thermal-receipt-print-root" className="hidden print:block">
            <ThermalReceipt order={completedOrder} cashReceived={lastCashReceived} printable />
          </div>,
          document.body,
        )}

      {/* Modal/Drawer: Ventas recientes (Reimprimir / Anular) */}
      <ResponsiveDialog
        open={recentOpen}
        onOpenChange={setRecentOpen}
        title="Ventas recientes"
        description="Reimprimí tickets o anulá una venta del turno abierto."
        className="sm:max-w-xl"
      >
        <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
          {loadingRecent ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Cargando ventas...</p>
          ) : recentOrders.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Todavía no hay ventas registradas.
            </p>
          ) : (
            recentOrders.map((o) => {
              const isCancelled = o.status === 'cancelled';
              return (
                <div
                  key={o.id}
                  className="flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">
                        Ticket #{String(o.ticketNumber).padStart(6, '0')}
                      </span>
                      <Badge
                        variant="secondary"
                        className={cn(
                          'text-[10px]',
                          isCancelled
                            ? 'bg-red-50 text-destructive'
                            : 'bg-emerald-50 text-emerald-700',
                        )}
                      >
                        {isCancelled ? 'Anulada' : 'Pagada'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {o.cashRegister?.name ?? 'Caja'} · {o.createdBy?.name ?? 'Cajero'} ·{' '}
                      <strong className="text-foreground">{formatARS(Number(o.totalAmount))}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setLastCashReceived(undefined);
                        setCompletedOrder(o);
                        setRecentOpen(false);
                      }}
                    >
                      <Printer className="mr-1 h-3.5 w-3.5" />
                      Reimprimir
                    </Button>
                    {!isCancelled && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setVoidReason('');
                          setVoidTarget(o);
                        }}
                      >
                        <Ban className="mr-1 h-3.5 w-3.5" />
                        Anular
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ResponsiveDialog>

      {/* Modal: Confirmar Anulación de Venta */}
      <ResponsiveDialog
        open={Boolean(voidTarget)}
        onOpenChange={(o) => !o && setVoidTarget(null)}
        title={`Anular Ticket #${voidTarget?.ticketNumber ?? ''}`}
        description="Esta acción marca la venta como anulada y la excluye de caja y reportes."
        className="sm:max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitVoidOrder();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Motivo (opcional)</Label>
            <Input
              id="void-reason"
              name="reason"
              maxLength={255}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Ej: Error de carga"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={voidSubmitting}>
              {voidSubmitting ? 'Anulando...' : 'Confirmar Anulación'}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      <PinOverrideDialog
        open={pinOverrideOpen}
        onOpenChange={setPinOverrideOpen}
        title="Autorizar anulación"
        description="Tu rol no permite anular ventas. Un usuario autorizado debe ingresar su PIN."
        onAuthorize={submitVoidOrder}
      />
    </PosShell>
  );
}
