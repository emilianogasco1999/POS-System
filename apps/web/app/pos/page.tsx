'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { CajaTrackingBoard, PaymentMethod, PinAuthorizationInput } from '@tano/shared';
import {
  ArrowLeftRight,
  Ban,
  Banknote,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  HandPlatter,
  History,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { fetchCajaTracking } from '@/components/kds/kds-api';
import { CajaComandasDialog } from '@/components/pos/caja-comandas-dialog';
import { OpenComandasDialog } from '@/components/pos/open-comandas-dialog';
import { MpQrDialog, type MpQrPaidInfo } from '@/components/pos/mp-qr-dialog';
import { PinOverrideDialog } from '@/components/pos/pin-override-dialog';
import { ComandaItemActions } from '@/components/tables/deliver-item-button';
import { PrepBadge, PrepOperatorNote } from '@/components/tables/prep-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Input } from '@/components/ui/input';
import { CartLine } from '@/components/pos/cart-line';
import { ProductTile } from '@/components/pos/product-tile';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';
import { originText } from '@/core/orders/origin';
import {
  cancelPayment,
  createMpQr,
  errorCode,
  errorText,
  fetchMpEnabled,
  getPayment,
  type MpPayment,
} from '@/core/api/payments';
import { formatARS, hasPermission, usePosStore } from '@/core/store/pos.store';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';
import {
  ThermalReceipt,
  type PrintableOrder,
} from '@/features/orders/presentation/components/thermal-receipt';
import { PaperWidthToggle } from '@/components/tables/receipt-print';
import { cn } from '@/lib/utils';

interface ProductOption {
  id: number;
  name: string;
  description: string | null;
  price: string | number;
  isAvailable: boolean;
  imageUrl?: string | null;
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
  const { tenant, profile, shift, cart, addToCart, updateQty, updateNote, clearCart } = usePosStore();
  const isPremium = tenant?.plan === 'premium';
  const canCarryComanda =
    hasPermission(profile, 'orders.create') ||
    hasPermission(profile, 'tables.open') ||
    hasPermission(profile, 'web_orders.decide');

  const [products, setProducts] = useState<ProductOption[]>([]);
  const [search, setSearch] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [comandasOpen, setComandasOpen] = useState(false);
  const [trackingBoard, setTrackingBoard] = useState<CajaTrackingBoard | null>(null);
  const [loadingTracking, setLoadingTracking] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [payOpen, setPayOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [payZone, setPayZone] = useState<'methods' | 'cashInput' | 'quickBills'>('methods');
  const [quickBillIdx, setQuickBillIdx] = useState(0);
  const [cashInput, setCashInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<PrintableOrder | null>(null);
  const [lastCashReceived, setLastCashReceived] = useState<number | undefined>(undefined);
  // Standard plan: comandas kept open until they are charged (Premium tracks tables and items instead).
  const [openComandasOpen, setOpenComandasOpen] = useState(false);
  const [openComandas, setOpenComandas] = useState<PrintableOrder[]>([]);
  const [loadingComandas, setLoadingComandas] = useState(false);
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

  useEffect(() => {
    let ignore = false;
    apiClient
      .get<{ data: ProductOption[] }>('/api/products?available=true')
      .then((res) => {
        if (!ignore) setProducts(res.data.data);
      })
      .catch(() => {
        if (!ignore) toast.error('No se pudo cargar el menú de bebidas');
      });
    return () => {
      ignore = true;
    };
  }, []);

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

  const activeFocusedIndex =
    filteredProducts.length === 0 ? 0 : Math.min(focusedIndex, filteredProducts.length - 1);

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
      const trimmedCustomer = customerName.trim();
      const res = await apiClient.post<{ data: PrintableOrder }>('/api/orders', {
        cashRegisterId: shift.cashRegisterId,
        cashShiftId: shift.id,
        paymentMethod,
        ...(trimmedCustomer ? { customerName: trimmedCustomer } : {}),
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
        setCustomerName('');
        return;
      }
      setLastCashReceived(paymentMethod === 'cash' ? cashReceived : undefined);
      setCompletedOrder(res.data.data);
      setPayOpen(false);
      clearCart();
      setCustomerName('');
      toast.success(`Venta registrada · Ticket #${res.data.data.ticketNumber}`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'No se pudo registrar la venta';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }, [cart, cashReceived, clearCart, customerName, paymentMethod, shift, submitting, total]);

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

  const shiftId = shift?.id;
  const loadTracking = useCallback(async () => {
    if (!isPremium) return;
    setLoadingTracking(true);
    try {
      setTrackingBoard(await fetchCajaTracking(shiftId));
    } catch {
      // Keep last known tracking board on transient errors.
    } finally {
      setLoadingTracking(false);
    }
  }, [isPremium, shiftId]);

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

  const recentOpenRef = useRef(recentOpen);
  const loadTrackingRef = useRef(loadTracking);
  const loadRecentRef = useRef(loadRecentOrders);
  useEffect(() => {
    recentOpenRef.current = recentOpen;
    loadTrackingRef.current = loadTracking;
    loadRecentRef.current = loadRecentOrders;
  });

  useRealtimeRefresh(
    ['caja-items-ready', 'caja-orders-changed', 'kds-changed', 'order-voided', 'stream-open'],
    () => {
      if (isPremium) void loadTrackingRef.current();
      if (recentOpenRef.current) void loadRecentRef.current();
    },
  );

  useEffect(() => {
    if (!isPremium) return;
    void loadTrackingRef.current();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadTrackingRef.current();
    }, 15_000);
    return () => clearInterval(timer);
  }, [isPremium, shiftId]);

  const loadOpenComandas = useCallback(async () => {
    setLoadingComandas(true);
    try {
      const res = await apiClient.get<{ data: PrintableOrder[] }>('/api/orders?status=open');
      setOpenComandas(res.data.data);
    } catch {
      toast.error('No se pudieron cargar las comandas abiertas');
    } finally {
      setLoadingComandas(false);
    }
  }, []);

  const loadOpenComandasRef = useRef(loadOpenComandas);
  useEffect(() => {
    loadOpenComandasRef.current = loadOpenComandas;
  });
  const hasShift = Boolean(shift);
  useEffect(() => {
    if (isPremium || !hasShift) return;
    void loadOpenComandasRef.current();
  }, [isPremium, hasShift]);

  const handleSaveComanda = useCallback(async () => {
    if (!shift || cart.length === 0 || submitting) return;
    const name = customerName.trim();
    if (!name) {
      toast.error('Poné un nombre para la comanda, por ejemplo "Mesa 4"');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.post<{ data: PrintableOrder }>('/api/orders', {
        cashRegisterId: shift.cashRegisterId,
        cashShiftId: shift.id,
        deferPayment: true,
        customerName: name,
        items: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          ...(c.note?.trim() ? { note: c.note.trim() } : {}),
        })),
      });
      clearCart();
      setCustomerName('');
      toast.success(`Comanda guardada · ${name} · Ticket #${res.data.data.ticketNumber}`);
      await loadOpenComandas();
    } catch (err: unknown) {
      toast.error(errorText(err, 'No se pudo guardar la comanda'));
    } finally {
      setSubmitting(false);
    }
  }, [cart, clearCart, customerName, loadOpenComandas, shift, submitting]);

  const addCartToComanda = useCallback(
    async (order: PrintableOrder) => {
      if (cart.length === 0) return;
      try {
        await apiClient.post(`/api/orders/${order.id}/items`, {
          items: cart.map((c) => ({
            productId: c.productId,
            quantity: c.quantity,
            ...(c.note?.trim() ? { note: c.note.trim() } : {}),
          })),
        });
        clearCart();
        toast.success(`Agregado a ${order.customerName ?? `ticket #${order.ticketNumber}`}`);
        await loadOpenComandas();
      } catch (err: unknown) {
        toast.error(errorText(err, 'No se pudo agregar a la comanda'));
      }
    },
    [cart, clearCart, loadOpenComandas],
  );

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
      if (!isPremium) await loadOpenComandas();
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
        const product = filteredProducts[activeFocusedIndex];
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
      if (e.key === 'Enter' && isInSearch && filteredProducts[activeFocusedIndex]) {
        const product = filteredProducts[activeFocusedIndex];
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
        const product = filteredProducts[activeFocusedIndex];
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
    activeFocusedIndex,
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
          {isPremium && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setComandasOpen(true);
                void loadTracking();
              }}
              className="gap-1.5"
            >
              <HandPlatter className="h-4 w-4" />
              <span className="hidden sm:inline">Comandas</span>
              {(trackingBoard?.readyItemsCount ?? 0) > 0 ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-success-bg px-1.5 text-xs font-semibold tabular-nums text-success-ink">
                  {trackingBoard!.readyItemsCount}
                </span>
              ) : (trackingBoard?.activeOrdersCount ?? 0) > 0 ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-secondary px-1.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {trackingBoard!.activeOrdersCount}
                </span>
              ) : null}
            </Button>
          )}
          {!isPremium && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setOpenComandasOpen(true);
                void loadOpenComandas();
              }}
              className="gap-1.5"
            >
              <ClipboardList className="h-4 w-4" />
              <span className="hidden sm:inline">Comandas</span>
              {openComandas.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-secondary px-1.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {openComandas.length}
                </span>
              )}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRecentOpen(true);
              void loadRecentOrders();
            }}
            className="gap-1.5"
          >
            <History className="h-4 w-4" />
            <span className="hidden sm:inline">Ventas</span>
          </Button>
          {!shift ? (
            <Link href="/cash-registers">
              <Button size="sm">
                Abrir turno
              </Button>
            </Link>
          ) : (
            <Link href="/cash-registers">
              <Button variant="outline" size="sm">
                Cambiar caja
              </Button>
            </Link>
          )}
        </div>
      }
    >
      <div className="grid h-full min-h-0 grid-cols-1 grid-rows-1 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        {/* Left/Center: Menu Grid */}
        <section className="flex min-h-0 flex-col gap-4 p-4 pb-0 lg:p-6 lg:pb-0">
          {!shift && (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-warning/20 bg-warning-bg p-4 text-warning-ink sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-medium">No tenés un turno de caja abierto</p>
                <p className="text-xs">
                  Seleccioná una caja en Cajas para abrir turno y poder emitir tickets.
                </p>
              </div>
              <Link href="/cash-registers">
                <Button size="sm">
                  Ir a Cajas
                </Button>
              </Link>
            </div>
          )}

          {pendingMp && (
            <div
              role="status"
              className="flex flex-col items-start justify-between gap-3 rounded-xl border border-info/20 bg-info-bg p-4 text-info-ink sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-medium">
                  Venta pendiente de cobro #{pendingMp.order.ticketNumber}
                </p>
                <p className="text-xs">
                  {formatARS(pendingMp.total)} · QR Mercado Pago sin confirmar.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                 
                  onClick={() => setMpOpen(true)}
                >
                  Ver QR
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                 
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
                placeholder="Buscar producto"
                className="pl-9"
              />
            </div>

            <div className="hidden items-center gap-4 text-xs text-muted-foreground 2xl:flex">
              <span className="flex items-center gap-1.5">
                <Kbd>↑↓←→</Kbd> navegar
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>Espacio</Kbd> agregar
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>Ctrl+Enter</Kbd> cobrar
              </span>
            </div>
          </div>

          {/* Menu Cards */}
          <div
            ref={gridRef}
            className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-1 pb-24 sm:grid-cols-3 lg:pb-6 2xl:grid-cols-4"
          >
            {filteredProducts.map((product, idx) => {
              const inCart = cart.find((c) => c.productId === product.id);
              const isFocused = idx === activeFocusedIndex;
              return (
                <ProductTile
                  key={product.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  name={product.name}
                  price={Number(product.price)}
                  imageUrl={product.imageUrl}
                  quantity={inCart?.quantity}
                  focused={isFocused}
                  onClick={() => {
                    setFocusedIndex(idx);
                    addToCart({
                      productId: product.id,
                      name: product.name,
                      unitPrice: Number(product.price),
                    });
                  }}
                />
              );
            })}
          </div>
        </section>

        {/* Right: Desktop Checkout Panel */}
        <aside className="hidden min-h-0 flex-col border-l border-border bg-card lg:flex">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Orden actual</h2>
                <p className="text-xs text-muted-foreground">
                  {shift ? `${shift.cashRegisterName} · Turno #${shift.shiftNumber}` : 'Sin turno abierto'}
                </p>
              </div>
              {cart.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    clearCart();
                    setCustomerName('');
                  }}
                  className="text-destructive"
                >
                  <Trash2 className="size-3.5" />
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
                  <CartLine
                    key={item.productId}
                    name={item.name}
                    unitPrice={item.unitPrice}
                    quantity={item.quantity}
                    onQtyChange={(delta) => updateQty(item.productId, delta)}
                    note={
                      <Input
                        value={item.note ?? ''}
                        onChange={(e) => updateNote(item.productId, e.target.value)}
                        maxLength={255}
                        placeholder="Nota (ej: sin cebolla)"
                        aria-label={`Nota para ${item.name}`}
                        className="h-8 text-xs"
                      />
                    }
                  />
                ))
              )}
            </div>
          </div>

          <div className="shrink-0 space-y-3 border-t border-border p-5">
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                maxLength={80}
                placeholder="Cliente / Referencia (opcional)"
                aria-label="Cliente o referencia del pedido"
                className="h-9 pl-8 text-xs"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
              <span className="text-sm text-muted-foreground">Total ({totalQty} ítems)</span>
              <span className="text-xl font-semibold tabular-nums">{formatARS(total)}</span>
            </div>
            <Button
              onClick={openPaymentModal}
              disabled={cart.length === 0 || !shift}
              size="xl"
              className="w-full"
            >
              Cobrar {formatARS(total)}
              <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground/80">Ctrl+Enter</Kbd>
            </Button>
            {!isPremium && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleSaveComanda()}
                disabled={cart.length === 0 || !shift || submitting}
                className="w-full gap-1.5"
              >
                <ClipboardList className="h-4 w-4" />
                Guardar comanda
              </Button>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart CTA */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card p-3 lg:hidden print:hidden">
          <Button
            onClick={openPaymentModal}
            size="xl" className="w-full justify-between"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              Cobrar ({totalQty} ítems)
            </span>
            <span className="tabular-nums">{formatARS(total)}</span>
          </Button>
        </div>
      )}

      {/* Modal/Drawer: Cobro con 4 Métodos (cash, transfer, card, qr) */}
      <ResponsiveDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        title="Cobrar orden"
        description={`${shift?.cashRegisterName ?? ''} · Turno #${shift?.shiftNumber ?? ''} · ${totalQty} ítems`}
        className="sm:max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
            <span className="text-sm text-muted-foreground">Total a cobrar</span>
            <span className="text-2xl font-semibold tabular-nums">{formatARS(total)}</span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pos-customer-name">Cliente / Referencia (opcional)</Label>
            <Input
              id="pos-customer-name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={80}
              placeholder="Ej: Juan / Campera azul"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Método de pago</Label>
              <span className="hidden text-xs text-muted-foreground sm:inline">← → Elegir · ↑ ↓ Bajar</span>
            </div>
            <div
              className={cn(
                'grid grid-cols-2 gap-2 rounded-xl p-1 transition-shadow sm:grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))]',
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
                      'flex flex-col items-center gap-1.5 rounded-lg border py-3 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-accent text-primary-ink'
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
                    'h-11 text-lg font-medium tabular-nums',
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
                      'h-8 rounded-lg border px-3 text-xs font-medium tabular-nums transition-colors',
                      cashReceived === Number(val)
                        ? 'border-primary bg-accent text-primary-ink'
                        : 'border-border bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-success-bg px-4 py-3 text-success-ink">
                <span className="text-sm font-medium">Vuelto a entregar</span>
                <span className="text-lg font-semibold tabular-nums">{formatARS(change)}</span>
              </div>
            </div>
          )}

          <Button
            onClick={handleConfirmOrder}
            disabled={submitting || insufficientCash}
            size="xl"
            className="w-full"
          >
            {submitting ? (
              'Registrando…'
            ) : (
              <>
                Confirmar cobro
                <Kbd className="hidden sm:inline-flex border-primary-foreground/30 bg-transparent text-primary-foreground/80">Ctrl+Enter</Kbd>
              </>
            )}
          </Button>
          {!isPremium && (
            <Button
              type="button"
              variant="outline"
              disabled={submitting || !customerName.trim()}
              onClick={async () => {
                await handleSaveComanda();
                setPayOpen(false);
              }}
              title={customerName.trim() ? undefined : 'Escribí un nombre arriba, por ejemplo "Mesa 4"'}
              className="w-full gap-1.5"
            >
              <ClipboardList className="h-4 w-4" />
              Guardar como comanda (cobrar después)
            </Button>
          )}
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
        title="Venta registrada"
        description={`Ticket #${String(completedOrder?.ticketNumber ?? 0).padStart(6, '0')}`}
        centeredHeader
        headerIcon={
          <div className="mb-1 flex size-12 items-center justify-center rounded-full bg-success-bg text-success-ink">
            <CheckCircle2 className="size-6" strokeWidth={1.5} />
          </div>
        }
      >
        {completedOrder && (
          <div className="max-h-[50vh] overflow-y-auto py-1">
            <ThermalReceipt order={completedOrder} cashReceived={lastCashReceived} />
          </div>
        )}
        <PaperWidthToggle className="justify-center" />

        <div className="grid grid-cols-2 gap-2.5 pt-3">
          <Button
            variant="outline"
            onClick={() => window.print()}
            size="lg"
          >
            <Printer className="h-4 w-4" />
            Imprimir ticket
          </Button>
          <Button onClick={() => setCompletedOrder(null)} size="lg">
            Nueva venta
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
            <p className="py-6 text-center text-sm text-muted-foreground">Cargando ventas…</p>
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
                  className="space-y-2.5 rounded-xl border border-border p-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          Ticket <span className="font-mono">#{String(o.ticketNumber).padStart(6, '0')}</span>
                        </span>
                        {o.customerName && (
                          <span className="text-sm font-medium text-foreground">· {o.customerName}</span>
                        )}
                        <Badge variant={isCancelled ? 'destructive' : 'success'}>
                          {isCancelled ? 'Anulada' : 'Pagada'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {originText(o)} · {o.cashRegister?.name ?? 'Caja'} · {o.createdBy?.name ?? 'Cajero'} ·{' '}
                        <span className="font-medium tabular-nums text-foreground">{formatARS(Number(o.totalAmount))}</span>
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
                        <Printer className="size-3.5" />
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
                          <Ban className="size-3.5" />
                          Anular
                        </Button>
                      )}
                    </div>
                  </div>

                  {isPremium && !isCancelled && o.items.length > 0 && (
                    <ul className="space-y-1.5 border-t border-border pt-2 text-xs">
                      {o.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-medium">
                              {item.quantity} × {item.productNameSnapshot}
                            </span>
                            <span className="ml-2">
                              <PrepOperatorNote pickedUpBy={item.pickedUpBy} deliveredBy={item.deliveredBy} />
                            </span>
                          </div>
                          {item.prepStatus && (
                            <div className="flex items-center gap-1.5">
                              <PrepBadge status={item.prepStatus} />
                              {canCarryComanda && (
                                <ComandaItemActions
                                  itemId={item.id}
                                  status={item.prepStatus}
                                  onDone={() => {
                                    void loadRecentOrders();
                                    void loadTracking();
                                  }}
                                />
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </div>
      </ResponsiveDialog>

      {!isPremium && (
        <OpenComandasDialog
          open={openComandasOpen}
          onOpenChange={setOpenComandasOpen}
          orders={openComandas}
          loading={loadingComandas}
          cartCount={cart.length}
          onAddCart={addCartToComanda}
          onCharged={(paid, cashReceived) => {
            setOpenComandasOpen(false);
            setLastCashReceived(cashReceived);
            setCompletedOrder(paid);
            toast.success(`Comanda cobrada · Ticket #${paid.ticketNumber}`);
            void loadOpenComandas();
          }}
          onVoid={(order) => {
            setOpenComandasOpen(false);
            setVoidTarget(order);
          }}
        />
      )}

      {/* Modal: Confirmar Anulación de Venta */}
      <ResponsiveDialog
        open={Boolean(voidTarget)}
        onOpenChange={(o) => !o && setVoidTarget(null)}
        title={`Anular ticket #${voidTarget?.ticketNumber ?? ''}`}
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
              {voidSubmitting ? 'Anulando…' : 'Confirmar anulación'}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {isPremium && (
        <CajaComandasDialog
          open={comandasOpen}
          onOpenChange={setComandasOpen}
          board={trackingBoard}
          loading={loadingTracking}
          canAct={canCarryComanda}
          onRefresh={() => void loadTracking()}
        />
      )}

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
