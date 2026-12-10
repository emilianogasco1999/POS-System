'use client';

import { LayoutGrid, Lock, Sparkles } from 'lucide-react';
import { PosShell } from '@/components/layout/pos-shell';
import { usePosStore } from '@/core/store/pos.store';

export default function TablesPage() {
  const tenant = usePosStore((state) => state.tenant);
  const isPremium = tenant?.plan === 'premium';

  return (
    <PosShell title="Mesas">
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 p-6 pt-16 text-center">
        {isPremium ? (
          <>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-primary">
              <LayoutGrid className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold tracking-tight">Mesas</h2>
            <p className="text-sm text-muted-foreground">
              Tu plan Premium incluye la gestión de mesas y cuentas abiertas. El mapa de mesas
              estará disponible en la próxima versión.
            </p>
          </>
        ) : (
          <>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold tracking-tight">Mesas es una función Premium</h2>
            <p className="text-sm text-muted-foreground">
              Gestioná mesas, cuentas abiertas y comandas por estación pasándote al plan Premium.
            </p>
            <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-accent px-4 py-3 text-sm font-semibold text-primary">
              <Sparkles className="h-4 w-4" />
              Escribinos para pasar a Premium
            </div>
          </>
        )}
      </div>
    </PosShell>
  );
}
