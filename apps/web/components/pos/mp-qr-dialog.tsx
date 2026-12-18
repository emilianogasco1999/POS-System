'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaymentMethod } from '@tano/shared';
import { ArrowLeftRight, Banknote, CheckCircle2, CreditCard, QrCode, XCircle } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import {
  cancelPayment,
  chargeOpenOrder,
  createMpQr,
  errorCode,
  errorText,
  getPayment,
  type ManualChargeMethod,
  type MpPayment,
} from '@/core/api/payments';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';
import { useRealtimeRefresh } from '@/core/realtime/realtime-bus';


const POLL_MS = 3000;

const MANUAL_METHODS: Array<{ id: ManualChargeMethod; label: string; icon: typeof Banknote }> = [
  { id: 'cash', label: 'Efectivo', icon: Banknote },
  { id: 'transfer', label: 'Transf.', icon: ArrowLeftRight },
  { id: 'card', label: 'Tarjeta', icon: CreditCard },
  { id: 'qr', label: 'Pago QR', icon: QrCode },
];

export interface MpQrPaidInfo {
  method: PaymentMethod;
  cashReceived?: number;
}

interface MpQrDialogProps {
  open: boolean;
  orderId: number;
  /** Order total in ARS; shown while the QR is being generated. */
  amount: number;
  /** Latest payment attempt known by the caller. When null, the dialog creates one on open. */
  payment: MpPayment | null;
  /**
   * Page-controlled mode (all three set): the page owns QR creation, so reopening the dialog never
   * creates a second one, and polls the attempt itself. Without them the dialog is self-contained.
   */
  creating?: boolean;
  createError?: string | null;
  onGenerate?: () => void;
  onPaymentChange: (payment: MpPayment | null) => void;
  /** The order is paid (approved QR, or charged with another method). */
  onPaid: (info: MpQrPaidInfo) => void;
  /** Dialog dismissed. The sale stays open/pending. */
  onClose: () => void;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Mounts the dialog body only while open, so its local state starts fresh each time. */
export function MpQrDialog(props: MpQrDialogProps) {
  return props.open ? <MpQrDialogBody {...props} /> : null;
}

function MpQrDialogBody({
  open,
  orderId,
  amount,
  payment,
  creating: pageCreating,
  createError: pageCreateError,
  onGenerate: pageGenerate,
  onPaymentChange,
  onPaid,
  onClose,
}: MpQrDialogProps) {
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<{ data: string; url: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [choosingOther, setChoosingOther] = useState(false);
  const [method, setMethod] = useState<ManualChargeMethod>('cash');
  const [cashInput, setCashInput] = useState(String(amount));

  const onPaidRef = useRef(onPaid);
  const onPaymentChangeRef = useRef(onPaymentChange);
  useEffect(() => {
    onPaidRef.current = onPaid;
    onPaymentChangeRef.current = onPaymentChange;
  });
  const pageControlled = pageGenerate !== undefined;
  const [localCreating, setLocalCreating] = useState(false);
  const [localCreateError, setLocalCreateError] = useState<string | null>(null);
  const creatingRef = useRef(false);
  const createError = pageControlled ? (pageCreateError ?? null) : localCreateError;
  const creatingNow = pageControlled ? Boolean(pageCreating) : localCreating;
  const creating = creatingNow || (!payment && !createError);

  const qrImage = qr && qr.data === payment?.qrData ? qr.url : null;
  const status = payment?.status;
  const paymentAmount = payment ? Number(payment.amount) : amount;

  const generate = useCallback(async () => {
    setChoosingOther(false);
    if (pageGenerate) {
      pageGenerate();
      return;
    }
    if (creatingRef.current) return;
    creatingRef.current = true;
    setLocalCreating(true);
    setLocalCreateError(null);
    try {
      onPaymentChangeRef.current(await createMpQr(orderId));
    } catch (err) {
      setLocalCreateError(
        errorCode(err) === 'MP_NOT_LINKED'
          ? 'Mercado Pago no está vinculado. Cobrá con otro medio.'
          : errorText(err, 'No se pudo generar el QR'),
      );
    } finally {
      creatingRef.current = false;
      setLocalCreating(false);
    }
  }, [orderId, pageGenerate]);

  // Create the attempt when the dialog opens without one (the page guards against one in flight).
  const generateRef = useRef(generate);
  useEffect(() => {
    generateRef.current = generate;
  });
  useEffect(() => {
    if (!payment && !creatingNow && !createError) void generateRef.current();
  }, [payment, creatingNow, createError]);

  // Render the QR image from qrData.
  const qrData = payment?.qrData;
  useEffect(() => {
    if (!qrData) return;
    let ignore = false;
    QRCode.toDataURL(qrData, { width: 320, margin: 2 })
      .then((url) => {
        if (!ignore) setQr({ data: qrData, url });
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [qrData]);

  // Countdown tick, only while waiting.
  useEffect(() => {
    if (status !== 'pending') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [status]);

  // Self-contained mode: poll every 3 s while pending, sequentially so requests never overlap. In
  // page-controlled mode the page polls instead (it keeps running with the dialog closed).
  const paymentId = payment?.id;
  // The server says a payment landed: check the attempt right away instead of waiting for the poll.
  const checkNowRef = useRef<(() => void) | null>(null);
  useRealtimeRefresh(['payment-confirmed'], () => checkNowRef.current?.());

  useEffect(() => {
    if (pageControlled || status !== 'pending' || paymentId === undefined || busy) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const tick = async () => {
      // A realtime nudge can land while a check is running: one chain only.
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await getPayment(paymentId);
        if (stopped) return;
        if (next.status !== 'pending') {
          onPaymentChangeRef.current(next);
          if (next.status === 'approved') {
            toast.success('Pago aprobado');
            onPaidRef.current({ method: 'mp_qr' });
          }
          return;
        }
      } catch {
        // Transient error: keep polling.
      } finally {
        inFlight = false;
      }
      if (!stopped) timer = setTimeout(() => void tick(), POLL_MS);
    };
    timer = setTimeout(() => void tick(), POLL_MS);
    checkNowRef.current = () => {
      if (timer) clearTimeout(timer);
      void tick();
    };
    return () => {
      stopped = true;
      checkNowRef.current = null;
      if (timer) clearTimeout(timer);
    };
  }, [pageControlled, status, paymentId, busy]);

  const handleCancel = async () => {
    if (!payment || busy) return;
    setBusy(true);
    try {
      const result = await cancelPayment(payment.id);
      onPaymentChange(result);
      if (result.status === 'approved') {
        toast.success('Pago aprobado');
        onPaid({ method: 'mp_qr' });
      } else {
        setChoosingOther(true);
      }
    } catch (err) {
      toast.error(errorText(err, 'No se pudo cancelar el intento'));
    } finally {
      setBusy(false);
    }
  };

  const cashReceived = Number.parseFloat(cashInput) || 0;
  const cashShort = method === 'cash' && cashReceived < amount;

  const handleChargeOther = async () => {
    if (busy || cashShort) return;
    setBusy(true);
    try {
      await chargeOpenOrder(orderId, method, method === 'cash' ? cashReceived : undefined);
      onPaid({ method, ...(method === 'cash' ? { cashReceived } : {}) });
    } catch (err) {
      if (errorCode(err) === 'PAYMENT_ALREADY_APPROVED') {
        // The buyer paid the QR first: the sale is already paid, nothing was charged manually.
        toast.success('Pago aprobado');
        onPaid({ method: 'mp_qr' });
        return;
      }
      toast.error(errorText(err, 'No se pudo cobrar la venta'));
    } finally {
      setBusy(false);
    }
  };

  const remainingMs = payment ? new Date(payment.expiresAt).getTime() - now : 0;
  const showPicker = choosingOther || status === 'cancelled' || (!payment && Boolean(createError));
  const retryable = status === 'expired' || status === 'failed';

  let liveMessage = '';
  if (creating) liveMessage = 'Generando QR…';
  else if (status === 'pending') liveMessage = 'Esperando el pago…';
  else if (status === 'cancelled') liveMessage = 'Intento cancelado';
  else if (status === 'expired') liveMessage = 'El QR venció';
  else if (status === 'failed') liveMessage = 'El pago falló';
  else if (status === 'approved') liveMessage = 'Pago aprobado';

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="QR Mercado Pago"
      description={`Total ${formatARS(paymentAmount)}`}
      className="sm:max-w-sm"
    >
      <div className="space-y-4">
        <p role="status" aria-live="polite" className="sr-only">
          {liveMessage}
        </p>

        {status === 'pending' && !showPicker && (
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-72 w-72 max-w-full items-center justify-center rounded-xl border border-border bg-white p-2">
              {qrImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrImage}
                  alt={`Código QR de Mercado Pago por ${formatARS(paymentAmount)}`}
                  className="h-full w-full"
                />
              ) : (
                <span className="text-sm text-muted-foreground">Dibujando QR…</span>
              )}
            </div>
            <p className="text-3xl font-semibold tabular-nums">{formatARS(paymentAmount)}</p>
            <p className="text-sm text-muted-foreground" aria-hidden="true">
              Esperando el pago… · vence en{' '}
              <span className="font-mono font-medium text-foreground">
                {formatRemaining(remainingMs)}
              </span>
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleCancel()}
              disabled={busy}
              className="w-full"
            >
              {busy ? 'Cancelando...' : 'Cancelar'}
            </Button>
          </div>
        )}

        {creating && !payment && (
          <p className="py-10 text-center text-sm text-muted-foreground">Generando QR…</p>
        )}

        {!creating && !payment && createError && (
          <div className="space-y-2 text-center">
            <XCircle className="mx-auto h-8 w-8 text-destructive" />
            <p className="text-sm font-medium">{createError}</p>
          </div>
        )}

        {retryable && !showPicker && (
          <div className="space-y-3 text-center">
            <XCircle className="mx-auto h-8 w-8 text-destructive" />
            <p className="text-sm font-medium">
              {status === 'expired' ? 'El QR venció sin recibir el pago.' : 'El pago no se pudo completar.'}
            </p>
            <div className="grid gap-2">
              <Button type="button" onClick={() => void generate()} disabled={creating}>
                Generar otro QR
              </Button>
              <Button type="button" variant="outline" onClick={() => setChoosingOther(true)}>
                Cobrar con otro medio
              </Button>
            </div>
          </div>
        )}

        {status === 'approved' && (
          <div className="space-y-2 text-center">
            <CheckCircle2 className="mx-auto size-8 text-success" strokeWidth={1.5} />
            <p className="text-sm font-medium">Pago aprobado</p>
          </div>
        )}

        {showPicker && (
          <div className="space-y-3">
            {status === 'cancelled' && (
              <p className="text-center text-sm font-semibold">Intento cancelado</p>
            )}
            <div className="grid grid-cols-4 gap-2">
              {MANUAL_METHODS.map((pm) => {
                const Icon = pm.icon;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setMethod(pm.id)}
                    aria-pressed={method === pm.id}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-lg border py-3 text-xs font-medium transition-colors',
                      method === pm.id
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
            {method === 'cash' && (
              <div className="space-y-1.5">
                <Label htmlFor="mp-other-cash">Efectivo recibido (ARS)</Label>
                <Input
                  id="mp-other-cash"
                  type="number"
                  min={0}
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Vuelto: {formatARS(Math.max(0, cashReceived - amount))}
                </p>
              </div>
            )}
            <Button
              type="button"
              onClick={() => void handleChargeOther()}
              disabled={busy || cashShort}
              className="h-11 w-full"
            >
              {busy ? 'Cobrando...' : `Cobrar ${formatARS(amount)}`}
            </Button>
            {payment && retryable === false && status === 'cancelled' && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => void generate()}
                disabled={creating}
                className="w-full"
              >
                Generar otro QR
              </Button>
            )}
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}
