export const SUBSCRIPTION_STATUS = ['trial', 'active', 'past_due', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUS)[number];

export const SHIFT_STATUS = ['open', 'closed'] as const;
export type ShiftStatus = (typeof SHIFT_STATUS)[number];

export const CASH_MOVEMENT_TYPE = ['in', 'out'] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPE)[number];

export const PAYMENT_METHOD = ['cash', 'transfer', 'card', 'qr', 'mp_qr'] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

export const TENANT_PLAN = ['standard', 'premium'] as const;
export type TenantPlan = (typeof TENANT_PLAN)[number];

/**
 * Administrators are the owners of the business. The cap counts every profile with the Administrador role,
 * active or not, including the one created with the bar.
 */
export const MAX_ADMINS_BY_PLAN: Record<TenantPlan, number> = { standard: 1, premium: 3 };

export const PRODUCT_STATION = ['bar', 'kitchen'] as const;
export type ProductStation = (typeof PRODUCT_STATION)[number];

export const ORDER_STATUS = ['open', 'pending', 'paid', 'cancelled'] as const;
/** States that still accept new items. */
export const EDITABLE_ORDER_STATUS = ['open', 'pending'] as const satisfies readonly OrderStatus[];
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const ORDER_CHANNEL = ['pos', 'web'] as const;
export type OrderChannel = (typeof ORDER_CHANNEL)[number];

export const FULFILLMENT_TYPE = ['pickup', 'delivery'] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPE)[number];

/** draft = taken by the waiter but not confirmed yet (invisible to the kitchen/bar). */
export const PREP_STATUS = ['draft', 'pending', 'ready', 'picked_up', 'delivered'] as const;
export type PrepStatus = (typeof PREP_STATUS)[number];

export const PREP_STATUS_LABELS: Record<PrepStatus, string> = {
  draft: 'Sin enviar',
  pending: 'En preparación',
  ready: 'Listo',
  picked_up: 'Retirado',
  delivered: 'Entregado',
};

export const SPLIT_STATUS = ['pending', 'paid'] as const;
export type SplitStatus = (typeof SPLIT_STATUS)[number];
