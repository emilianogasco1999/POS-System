export const SUBSCRIPTION_STATUS = ['trial', 'active', 'past_due', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUS)[number];

export const USER_ROLE = ['admin', 'barra'] as const;
export type UserRole = (typeof USER_ROLE)[number];

export const SHIFT_STATUS = ['open', 'closed'] as const;
export type ShiftStatus = (typeof SHIFT_STATUS)[number];

export const PAYMENT_METHOD = ['cash', 'transfer', 'card', 'qr'] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

export const PRODUCT_STATION = ['bar', 'kitchen'] as const;
export type ProductStation = (typeof PRODUCT_STATION)[number];

export const ORDER_STATUS = ['completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
