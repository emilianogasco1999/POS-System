'use client';

import { Lock, Sparkles } from 'lucide-react';
import { PosShell } from '@/components/layout/pos-shell';
import { KdsBoard } from '@/components/kds/kds-board';
import { usePosStore } from '@/core/store/pos.store';

export default function KdsCocinaPage() {
  const tenant = usePosStore((state) => state.tenant);
  const isPremium = tenant?.plan === 'premium';

  return (
    <PosShell title="Cocina">
      {isPremium ? (
        <KdsBoard station="kitchen" />
      ) : (
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 p-6 pt-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold tracking-tight">Comandas es una función Premium</h2>
          <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-accent px-4 py-3 text-sm font-semibold text-primary">
            <Sparkles className="h-4 w-4" />
            Escribinos para pasar a Premium
          </div>
        </div>
      )}
    </PosShell>
  );
}
