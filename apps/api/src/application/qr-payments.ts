import { SELLER_AUDIENCE, publishHint } from './realtime-events.js';
import { randomUUID } from 'node:crypto';
import type { Payment, Prisma } from '@prisma/client';
import type { ManualPaymentMethod, PaymentAttempt } from '@tano/shared';
import { amountsMatch, mapGatewayStatus, type PaymentAttemptStatus } from '../domain/payment.js';
import { prisma } from '../infrastructure/database/prisma.client.js';
import {
  loadTenantMercadoPagoCredentials,
  type TenantMercadoPagoCredentials,
} from '../infrastructure/mercadopago/credentials.js';
import { getPaymentGateway } from '../infrastructure/payment-gateway-registry.js';
import { AppError } from '../presentation/middlewares/error-handler.js';
import { ensureNoDrafts } from './table-orders.js';
import {
  PaymentGatewayError,
  type GatewayOrder,
  type PaymentGateway,
} from './payment-gateway.js';

const QR_EXPIRES_IN = 'PT10M';
const QR_TTL_MS = 10 * 60_000;
/** Extra time past `expiresAt` before a QR still `created` at the gateway is expired locally. */
const EXPIRY_GRACE_MS = 60_000;

export const orderChargeInclude = {
  cashRegister: { select: { id: true, name: true } },
  items: true,
} as const;

/** The API shape of a payment attempt. */
export function toPaymentView(p: Payment): PaymentAttempt {
  return {
    id: p.id,
    orderId: p.orderId,
    status: p.status,
    amount: Number(p.amount),
    qrData: p.qrData,
    expiresAt: p.expiresAt ? p.expiresAt.toISOString() : null,
    approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
    needsReview: p.needsReview,
  };
}

/** 409 carrying the approved payment, so the client can show the sale as paid. */
export class PaymentAlreadyApprovedError extends AppError {
  constructor(public readonly payment: Payment) {
    super(409, 'El cliente ya pagó con Mercado Pago', 'PAYMENT_ALREADY_APPROVED');
  }
}

function alreadyApproved(payment: Payment): PaymentAlreadyApprovedError {
  return new PaymentAlreadyApprovedError(payment);
}

function gatewayFailure(err: unknown): AppError {
  if (err instanceof PaymentGatewayError) {
    if (err.code === 'UNAVAILABLE') {
      return new AppError(503, 'Mercado Pago no responde. Probá de nuevo en un momento.', 'MP_UNAVAILABLE');
    }
    if (err.code === 'INVALID_TOKEN') {
      return new AppError(409, 'El token de Mercado Pago ya no es válido. Volvé a vincularlo.', 'MP_TOKEN_INVALID');
    }
    return new AppError(502, 'Mercado Pago rechazó la solicitud', 'MP_REJECTED');
  }
  return err instanceof AppError ? err : new AppError(500, 'Internal server error');
}

/**
 * Moves a pending attempt to the gateway-reported terminal status. Conditional on `pending`, so a
 * concurrent approval or cancellation is never overwritten. Returns whether this call changed it.
 */
async function settleAttempt(paymentId: number, status: PaymentAttemptStatus): Promise<boolean> {
  const { count } = await prisma.payment.updateMany({
    where: { id: paymentId, status: 'pending' },
    data: { status },
  });
  return count > 0;
}

type Tx = Prisma.TransactionClient;

/** Row lock on an order (tenant-scoped): serializes attempt creation, charging, voiding and item changes. */
export async function lockOrder(tx: Tx, tenantId: number, orderId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} AND tenant_id = ${tenantId} FOR UPDATE`;
}

/** True when the order has an attempt that could still be paid by the buyer. */
export async function hasPendingAttempt(tx: Tx, tenantId: number, orderId: number): Promise<boolean> {
  return (await tx.payment.count({ where: { tenantId, orderId, status: 'pending' } })) > 0;
}

export function splitInProgressError(): AppError {
  return new AppError(
    409,
    'La cuenta está dividida: deshacé la división para modificar los ítems',
    'SPLIT_IN_PROGRESS',
  );
}

export function paymentInProgressError(): AppError {
  return new AppError(409, 'Cancelá el QR antes de modificar la venta', 'PAYMENT_IN_PROGRESS');
}

/**
 * Approves an attempt: in one transaction the attempt goes pending -> approved and the order
 * open -> paid (method mp_qr, shift still open). Idempotent and race-safe: every update is
 * conditional, so a second concurrent or repeated call changes 0 rows and does nothing.
 * Returns true only for the call that approved the attempt.
 */
export async function approvePayment(payment: Payment, gatewayOrder: GatewayOrder): Promise<boolean> {
  if (!amountsMatch(payment.amount.toString(), gatewayOrder.totalAmount)) {
    console.error(
      `[mercadopago] amount mismatch on payment ${payment.id}: attempt ${payment.amount} vs gateway ${gatewayOrder.totalAmount}; not approved`,
    );
    return false;
  }
  const approvedHere = await prisma.$transaction(async (tx) => {
    const approved = await tx.payment.updateMany({
      where: { id: payment.id, status: 'pending' },
      data: {
        status: 'approved',
        approvedAt: new Date(),
        ...(gatewayOrder.paymentId ? { mpPaymentId: gatewayOrder.paymentId } : {}),
      },
    });
    if (approved.count === 0) return false;

    const paid = await tx.order.updateMany({
      where: {
        id: payment.orderId,
        tenantId: payment.tenantId,
        status: 'open',
        cashShift: { status: 'open' },
      },
      data: { status: 'paid', paymentMethod: 'mp_qr' },
    });
    if (paid.count === 0) {
      // The money was received but the sale cannot be closed (shift closed or order changed meanwhile):
      // persist the fact so someone reviews it.
      await tx.payment.update({ where: { id: payment.id }, data: { needsReview: true } });
      console.error(
        `[mercadopago] payment ${payment.id} approved but order ${payment.orderId} is not open in an open shift; needs manual review`,
      );
    }
    return true;
  });
  if (approvedHere) await announcePaymentConfirmed(payment);
  return approvedHere;
}

/** Tells cashiers and waiters a QR payment landed (hint `payment-confirmed`); never fails the payment itself. */
async function announcePaymentConfirmed(payment: Payment): Promise<void> {
  try {
    const order = await prisma.order.findUnique({ where: { id: payment.orderId }, select: { ticketNumber: true } });
    publishHint({
      tenantId: payment.tenantId,
      type: 'payment-confirmed',
      audience: SELLER_AUDIENCE,
      data: { orderId: payment.orderId, ticketNumber: order?.ticketNumber ?? 0 },
    });
  } catch (err) {
    console.error('[mercadopago] could not announce payment confirmation:', err);
  }
}

/** Applies a gateway order state to an attempt. Returns true when the attempt was approved by this call. */
async function applyGatewayOrder(payment: Payment, gatewayOrder: GatewayOrder): Promise<boolean> {
  const mapped = mapGatewayStatus(gatewayOrder.status);
  if (mapped === 'approved') return approvePayment(payment, gatewayOrder);
  if (mapped === 'cancelled' || mapped === 'expired' || mapped === 'failed') {
    await settleAttempt(payment.id, mapped);
  }
  return false;
}

/**
 * Asks the gateway for the real state of a pending attempt and applies it. Used by the poll and the
 * webhook (never trust the payload). Gateway failures are rethrown only when `strict` is set.
 */
export async function syncPayment(
  payment: Payment,
  opts: { gateway?: PaymentGateway; strict?: boolean } = {},
): Promise<Payment> {
  if (payment.status !== 'pending' || !payment.mpOrderId) return payment;
  const creds = await loadTenantMercadoPagoCredentials(payment.tenantId);
  if (!creds) return payment;
  try {
    const gatewayOrder = await (opts.gateway ?? getPaymentGateway()).getOrder(creds.accessToken, payment.mpOrderId);
    await applyGatewayOrder(payment, gatewayOrder);
  } catch (err) {
    if (opts.strict) throw err;
    if (err instanceof PaymentGatewayError) {
      console.warn(`[mercadopago] could not sync payment ${payment.id}: ${err.code}`);
    } else {
      throw err;
    }
  }
  return prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
}

async function requireLinkedTenant(tenantId: number): Promise<TenantMercadoPagoCredentials> {
  const creds = await loadTenantMercadoPagoCredentials(tenantId);
  if (!creds) throw new AppError(409, 'Mercado Pago no está vinculado', 'MP_NOT_LINKED');
  return creds;
}

/** external_id of the Mercado Pago POS of a register (alphanumeric, up to 40 chars). */
function posExternalId(tenantId: number, registerId: number): string {
  return `tano${tenantId}r${registerId}`;
}

async function ensurePos(
  gateway: PaymentGateway,
  creds: TenantMercadoPagoCredentials,
  tenantId: number,
  registerId: number,
): Promise<string> {
  const register = await prisma.cashRegister.findFirst({
    where: { id: registerId, tenantId },
    select: { name: true, mpExternalPosId: true },
  });
  if (!register) throw new AppError(409, 'The cash register of this order no longer exists');
  if (register.mpExternalPosId) return register.mpExternalPosId;
  if (!creds.storeId) {
    throw new AppError(409, 'Mercado Pago no tiene una sucursal configurada', 'MP_NOT_LINKED');
  }
  const externalId = posExternalId(tenantId, registerId);
  try {
    await gateway.createPos(creds.accessToken, { storeId: creds.storeId, externalId, name: register.name });
  } catch (err) {
    // A concurrent request (or an earlier partial attempt) may have created it already: the id is deterministic.
    if (!(err instanceof PaymentGatewayError) || err.code !== 'REJECTED') throw gatewayFailure(err);
  }
  await prisma.cashRegister.updateMany({
    where: { id: registerId, tenantId, mpExternalPosId: null },
    data: { mpExternalPosId: externalId },
  });
  return externalId;
}

/**
 * Creates (or returns the live) Mercado Pago QR attempt of an open order.
 * Returns the attempt and whether it was newly created.
 */
export async function createQrAttempt(
  tenantId: number,
  orderId: number,
): Promise<{ payment: Payment; created: boolean }> {
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenantId },
    include: { cashShift: { select: { status: true } }, tenant: { select: { businessName: true } } },
  });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be charged`);
  if (order.cashShift?.status !== 'open' || !order.cashRegisterId) {
    throw new AppError(409, 'The cash shift of this order is closed');
  }
  const creds = await requireLinkedTenant(tenantId);
  const gateway = getPaymentGateway();

  // Settle stale attempts first (the buyer may have paid right at the edge). Done outside the order
  // lock because approving takes that lock too. The gateway is always asked before expiring anything.
  const existing = await prisma.payment.findMany({
    where: { tenantId, orderId, status: 'pending', mpOrderId: { not: null } },
    orderBy: { id: 'desc' },
  });
  for (const attempt of existing) {
    let synced: Payment;
    try {
      synced = await syncPayment(attempt, { gateway, strict: true });
    } catch (err) {
      throw gatewayFailure(err);
    }
    if (synced.status === 'approved') throw alreadyApproved(synced);
    if (
      synced.status === 'pending' &&
      synced.expiresAt &&
      synced.expiresAt.getTime() + EXPIRY_GRACE_MS <= Date.now()
    ) {
      await settleAttempt(synced.id, 'expired');
    }
  }

  const externalPosId = await ensurePos(gateway, creds, tenantId, order.cashRegisterId);

  // One transaction under the order row lock: concurrent requests queue here, so only the first one
  // creates a gateway order and the others get the same attempt back.
  return prisma.$transaction(
    async (tx) => {
      await lockOrder(tx, tenantId, orderId);
      const current = await tx.order.findFirst({ where: { id: orderId, tenantId }, select: { status: true } });
      if (current?.status !== 'open') throw new AppError(409, `Order is ${current?.status ?? 'missing'} and cannot be charged`);
      if ((await tx.orderSplit.count({ where: { tenantId, orderId } })) > 0) throw splitInProgressError();
      // A QR must not collect money for items the waiter has not confirmed yet.
      await ensureNoDrafts(tx, tenantId, orderId);

      const live = await tx.payment.findFirst({
        where: { tenantId, orderId, status: 'pending', mpOrderId: { not: null } },
        orderBy: { id: 'desc' },
      });
      if (live) return { payment: live, created: false };

      const attempt = await tx.payment.create({
        data: {
          tenantId,
          orderId,
          method: 'mp_qr',
          status: 'pending',
          amount: order.totalAmount,
          idempotencyKey: randomUUID(),
        },
      });
      try {
        const qr = await gateway.createQrOrder(creds.accessToken, {
          externalPosId,
          externalReference: `order-${order.id}-${attempt.id}`,
          totalAmount: Number(order.totalAmount),
          description: `${order.tenant.businessName} ticket #${order.ticketNumber}`,
          idempotencyKey: attempt.idempotencyKey,
          expiresIn: QR_EXPIRES_IN,
        });
        const payment = await tx.payment.update({
          where: { id: attempt.id },
          data: { mpOrderId: qr.id, qrData: qr.qrData, expiresAt: new Date(Date.now() + QR_TTL_MS) },
        });
        return { payment, created: true };
      } catch (err) {
        // Rolls back the attempt: nothing was created at the gateway.
        throw gatewayFailure(err);
      }
    },
    { timeout: 30_000, maxWait: 15_000 },
  );
}

/** Tenant-scoped lookup; 404 for another tenant's attempt. */
export async function findPayment(tenantId: number, paymentId: number): Promise<Payment> {
  const payment = await prisma.payment.findFirst({ where: { id: paymentId, tenantId } });
  if (!payment) throw new AppError(404, 'Payment not found');
  return payment;
}

/** Cancels a pending attempt (S2.3). Throws 409 PAYMENT_ALREADY_APPROVED when the buyer paid first. */
export async function cancelQrAttempt(tenantId: number, paymentId: number): Promise<Payment> {
  const payment = await findPayment(tenantId, paymentId);
  if (payment.status === 'approved') throw alreadyApproved(payment);
  if (payment.status !== 'pending') return payment;
  if (!payment.mpOrderId) return settleAndReload(payment, 'failed');

  const creds = await requireLinkedTenant(tenantId);
  const gateway = getPaymentGateway();
  try {
    await gateway.cancelOrder(creds.accessToken, payment.mpOrderId, randomUUID());
    return await settleAndReload(payment, 'cancelled');
  } catch (err) {
    if (err instanceof PaymentGatewayError && (err.code === 'REJECTED' || err.code === 'NOT_FOUND')) {
      // Not cancellable: find out why (already paid, expired, cancelled...).
      let gatewayOrder: GatewayOrder;
      try {
        gatewayOrder = await gateway.getOrder(creds.accessToken, payment.mpOrderId);
      } catch (inner) {
        throw gatewayFailure(inner);
      }
      await applyGatewayOrder(payment, gatewayOrder);
      const fresh = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (fresh.status === 'approved') throw alreadyApproved(fresh);
      if (fresh.status !== 'pending') return fresh;
    }
    throw gatewayFailure(err);
  }
}

async function settleAndReload(payment: Payment, status: PaymentAttemptStatus): Promise<Payment> {
  await settleAttempt(payment.id, status);
  const fresh = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
  if (fresh.status === 'approved') throw alreadyApproved(fresh);
  return fresh;
}

/**
 * Before an order is charged another way or voided, every pending attempt must end non-payable.
 * Each one is cancelled at the gateway; if the buyer paid first the attempt is approved and
 * PaymentAlreadyApprovedError is thrown; if it cannot be cancelled (outage, rejection) nothing is
 * changed and MP_CANCEL_FAILED is thrown. Attempts without a gateway order are failed locally.
 */
export async function ensureNoPayableAttempts(tenantId: number, orderId: number): Promise<void> {
  const pending = await prisma.payment.findMany({
    where: { tenantId, orderId, status: 'pending' },
    orderBy: { id: 'asc' },
  });
  for (const attempt of pending) {
    if (!attempt.mpOrderId) {
      await settleAttempt(attempt.id, 'failed');
      continue;
    }
    try {
      await cancelQrAttempt(tenantId, attempt.id);
    } catch (err) {
      if (err instanceof PaymentAlreadyApprovedError) throw err;
      console.warn(`[mercadopago] could not cancel attempt ${attempt.id} before closing the sale: ${String(err)}`);
      throw new AppError(503, 'No se pudo cancelar el QR en Mercado Pago. Probá de nuevo.', 'MP_CANCEL_FAILED');
    }
  }
}

export interface ChargeOrderParams {
  tenantId: number;
  orderId: number;
  paymentMethod: ManualPaymentMethod;
  cashReceived?: number;
  /** Restrict to one channel (the web orders endpoint only charges web orders). */
  channel?: 'pos' | 'web';
}

/**
 * Charges an open order with a manual method (open -> paid) while its shift is open.
 * Shared by POST /api/orders/:id/charge and POST /api/web-orders/:id/charge.
 */
export async function chargeOpenOrder(params: ChargeOrderParams) {
  const { tenantId, orderId, paymentMethod, cashReceived, channel } = params;
  const scope: Prisma.OrderWhereInput = { id: orderId, tenantId, ...(channel ? { channel } : {}) };

  const order = await prisma.order.findFirst({ where: scope, select: { status: true, totalAmount: true } });
  if (!order) throw new AppError(404, 'Order not found');
  if (order.status !== 'open') throw new AppError(409, `Order is ${order.status} and cannot be charged`);
  // Same rule the POS applies to counter sales: cash received must cover the total.
  if (paymentMethod === 'cash' && cashReceived !== undefined && cashReceived < Number(order.totalAmount)) {
    throw new AppError(400, 'Cash received is lower than the order total');
  }

  // A buyer must not be able to pay a QR that is still on screen after the sale was charged otherwise.
  await ensureNoPayableAttempts(tenantId, orderId);

  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, tenantId, orderId);
    // A QR created after the cancel step above would still be payable: refuse instead of charging twice.
    if (await hasPendingAttempt(tx, tenantId, orderId)) throw paymentInProgressError();
    // A split bill is charged part by part; charging it whole would double-count the parts.
    if ((await tx.orderSplit.count({ where: { tenantId, orderId } })) > 0) throw splitInProgressError();
    // Unsent items cannot be charged: the waiter confirms the order first.
    await ensureNoDrafts(tx, tenantId, orderId);
    // Re-validate under the lock: items added after the check above may have raised the total.
    if (paymentMethod === 'cash' && cashReceived !== undefined) {
      const fresh = await tx.order.findFirst({ where: scope, select: { totalAmount: true } });
      if (fresh && cashReceived < Number(fresh.totalAmount)) {
        throw new AppError(400, 'Cash received is lower than the order total');
      }
    }
    const { count } = await tx.order.updateMany({
      where: { ...scope, status: 'open', cashShift: { status: 'open' } },
      data: { status: 'paid', paymentMethod },
    });
    if (count === 0) {
      throw new AppError(409, 'The order can no longer be charged (its cash shift is closed or it was already paid)');
    }
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderChargeInclude });
  });
}
