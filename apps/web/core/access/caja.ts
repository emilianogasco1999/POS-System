import { canOperateCaja } from '@tano/shared';
import { hasPermission, type ActiveProfile } from '@/core/store/pos.store';

/** Caja (counter sales and the cash register picker) is for operators who sell and manage a shift. */
export function canAccessCaja(profile: ActiveProfile | null): boolean {
  return canOperateCaja((permission) => hasPermission(profile, permission));
}

/** First screen an operator is allowed to use: where login and a blocked page send them. */
export function homeRouteFor(profile: ActiveProfile | null): string {
  if (canAccessCaja(profile)) return '/cash-registers';
  if (hasPermission(profile, 'tables.open')) return '/tables';
  if (hasPermission(profile, 'kds.kitchen')) return '/kds/kitchen';
  if (hasPermission(profile, 'kds.bar')) return '/kds/bar';
  if (hasPermission(profile, 'web_orders.view')) return '/incoming';
  if (hasPermission(profile, 'reports.daily')) return '/reports';
  if (hasPermission(profile, 'catalog.edit')) return '/products';
  return '/tables';
}
