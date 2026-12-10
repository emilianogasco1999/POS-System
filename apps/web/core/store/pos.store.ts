'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ActiveTenant {
  id: number;
  businessName: string;
  email: string;
  subscriptionStatus: 'trial' | 'active' | 'past_due' | 'cancelled';
  maxBars: number;
}

export interface ActiveProfile {
  id: number;
  tenantId: number;
  name: string;
  role: 'admin' | 'barra';
}

export interface ActiveShift {
  id: number;
  barId: number;
  barName: string;
  openingCash: number;
  openedAt: string;
}

export interface CartItem {
  drinkId: number;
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
  setProfile: (profile: ActiveProfile | null) => void;
  setShift: (shift: ActiveShift | null) => void;
  addToCart: (item: { drinkId: number; name: string; unitPrice: number }) => void;
  updateQty: (drinkId: number, delta: number) => void;
  removeItem: (drinkId: number) => void;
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
      setProfile: (profile) => set({ profile }),
      setShift: (shift) => set({ shift }),
      addToCart: (item) =>
        set((state) => {
          const existing = state.cart.find((c) => c.drinkId === item.drinkId);
          if (existing) {
            return {
              cart: state.cart.map((c) =>
                c.drinkId === item.drinkId ? { ...c, quantity: c.quantity + 1 } : c,
              ),
            };
          }
          return { cart: [...state.cart, { ...item, quantity: 1 }] };
        }),
      updateQty: (drinkId, delta) =>
        set((state) => ({
          cart: state.cart
            .map((c) => (c.drinkId === drinkId ? { ...c, quantity: c.quantity + delta } : c))
            .filter((c) => c.quantity > 0),
        })),
      removeItem: (drinkId) =>
        set((state) => ({
          cart: state.cart.filter((c) => c.drinkId !== drinkId),
        })),
      clearCart: () => set({ cart: [] }),
      logout: () => set({ profile: null, shift: null, cart: [] }),
      disconnectTenant: () => set({ tenant: null, profile: null, shift: null, cart: [] }),
    }),
    {
      name: 'novapos-session',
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
