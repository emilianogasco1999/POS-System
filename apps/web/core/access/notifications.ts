import { hasPermission, type ActiveProfile } from '@/core/store/pos.store';

/** Permissions that make an operator a recipient of at least one kind of notification. */
const NOTIFICATION_PERMISSIONS = ['web_orders.view', 'orders.create', 'orders.void', 'cash.open', 'cash.close'] as const;

/** Whoever can act on a web order, QR payment, void or shift closure gets the bell. */
export function canReceiveNotifications(profile: ActiveProfile | null): boolean {
  return NOTIFICATION_PERMISSIONS.some((permission) => hasPermission(profile, permission));
}
