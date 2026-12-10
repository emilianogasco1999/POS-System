'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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
  role: 'admin' | 'barra';
}

export interface ActiveShift {
  id: number;
  cashRegisterId: number;
  cashRegisterName: string;
  openingCash: number;
  openedAt: string;
}

export interface CartItem {
  productId: number;
  name: string;
  unitPrice: number;
  quantity: number;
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
  setShift: (shift: ActiveShift | null) => void;
  addToCart: (item: { productId: number; name: string; unitPrice: number }) => void;
  updateQty: (productId: number, delta: number) => void;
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
      version: 1,
      migrate: (persisted) => {
        const state = (persisted ?? {}) as {
          tenant?: ActiveTenant | null;
          profile?: ActiveProfile | null;
          shift?: Partial<ActiveShift> | null;
        };
        const validShift =
          state.shift && typeof state.shift.cashRegisterId === 'number'
            ? (state.shift as ActiveShift)
            : null;
        return {
          tenant: state.tenant ?? null,
          profile: state.profile ?? null,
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

export function formatARS(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2,
  }).format(value);
}
