'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Permission } from '@tano/shared';

export interface ActiveTenant {
  id: number;
  businessName: string;
  email: string;
  subscriptionStatus: 'trial' | 'active' | 'past_due' | 'cancelled';
  plan: 'standard' | 'premium';
  maxCashRegisters: number;
}

export interface ActiveProfile {
  id: number;
  tenantId: number;
  name: string;
  roleId: number;
  role: string;
  isSystemRole: boolean;
  permissions: Permission[];
}

export function hasPermission(profile: ActiveProfile | null, permission: Permission): boolean {
  if (!profile) return false;
  if (profile.isSystemRole) return true;
  return profile.permissions.includes(permission);
}

export interface ActiveShift {
  id: number;
  /** Per-tenant number shown as "Turno #N"; `id` is the global row id. */
  shiftNumber: number;
  cashRegisterId: number;
  cashRegisterName: string;
  openingCash: number;
  openedAt: string;
  /** Informational end of the cashier's workday; drives the reminder banner only. */
  plannedEndAt?: string | null;
}

export interface CartItem {
  productId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  note?: string;
}

interface PosState {
  tenant: ActiveTenant | null;
  profile: ActiveProfile | null;
  shift: ActiveShift | null;
  cart: CartItem[];
  setTenant: (tenant: ActiveTenant | null) => void;
  /** Updates the tenant data (e.g. its plan) without ending the operator session. */
  refreshTenant: (tenant: ActiveTenant) => void;
  setProfile: (profile: ActiveProfile | null) => void;
  refreshProfile: (profile: ActiveProfile) => void;
  setShift: (shift: ActiveShift | null) => void;
  addToCart: (item: { productId: number; name: string; unitPrice: number }) => void;
  updateQty: (productId: number, delta: number) => void;
  updateNote: (productId: number, note: string) => void;
  removeItem: (productId: number) => void;
  clearCart: () => void;
  logout: () => void;
  disconnectTenant: () => void;
}

export const usePosStore = create<PosState>()(
  persist(
    (set) => ({
      tenant: null,
      profile: null,
      shift: null,
      cart: [],
      setTenant: (tenant) => set({ tenant, profile: null, shift: null, cart: [] }),
      refreshTenant: (tenant) => set({ tenant }),
      setProfile: (profile) => set({ profile }),
      refreshProfile: (profile) => set({ profile }),
      setShift: (shift) => set({ shift }),
      addToCart: (item) =>
        set((state) => {
          const existing = state.cart.find((c) => c.productId === item.productId);
          if (existing) {
            return {
              cart: state.cart.map((c) =>
                c.productId === item.productId ? { ...c, quantity: c.quantity + 1 } : c,
              ),
            };
          }
          return { cart: [...state.cart, { ...item, quantity: 1 }] };
        }),
      updateQty: (productId, delta) =>
        set((state) => ({
          cart: state.cart
            .map((c) => (c.productId === productId ? { ...c, quantity: c.quantity + delta } : c))
            .filter((c) => c.quantity > 0),
        })),
      updateNote: (productId, note) =>
        set((state) => ({
          cart: state.cart.map((c) => (c.productId === productId ? { ...c, note } : c)),
        })),
      removeItem: (productId) =>
        set((state) => ({
          cart: state.cart.filter((c) => c.productId !== productId),
        })),
      clearCart: () => set({ cart: [] }),
      logout: () => set({ profile: null, shift: null, cart: [] }),
      disconnectTenant: () => set({ tenant: null, profile: null, shift: null, cart: [] }),
    }),
    {
      name: 'tano-session',
      version: 3,
      migrate: (persisted) => {
        const state = (persisted ?? {}) as {
          tenant?: ActiveTenant | null;
          profile?: Partial<ActiveProfile> | null;
          shift?: Partial<ActiveShift> | null;
        };
        const validShift =
          state.shift &&
          typeof state.shift.cashRegisterId === 'number' &&
          typeof state.shift.shiftNumber === 'number'
            ? (state.shift as ActiveShift)
            : null;
        const validProfile =
          state.profile && Array.isArray(state.profile.permissions)
            ? (state.profile as ActiveProfile)
            : null;
        return {
          tenant: state.tenant ?? null,
          profile: validProfile,
          shift: validShift,
        };
      },
      partialize: (state) => ({
        tenant: state.tenant,
        profile: state.profile,
        shift: state.shift,
      }),
    },
  ),
);

export { formatARS } from '@/lib/format';
