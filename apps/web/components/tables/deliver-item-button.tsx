'use client';

import { useState } from 'react';
import type { PrepStatus } from '@tano/shared';
import { CheckCheck, PackageCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { markItemDelivered, markItemPickedUp } from '@/components/kds/kds-api';
import { errorText } from '@/core/api/payments';

/** "Retirar" button for an item ready at kitchen/bar (`ready -> picked_up`). */
export function PickupItemButton({ itemId, onDone }: { itemId: number; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);

  const pickup = async () => {
    setBusy(true);
    try {
      await markItemPickedUp(itemId);
      onDone?.();
    } catch (err) {
      toast.error(errorText(err, 'No se pudo marcar como retirado'));
      onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void pickup()}>
      <PackageCheck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
      Retirar
    </Button>
  );
}

/** "Entregado" button for an item that is ready or already picked up (`ready|picked_up -> delivered`). */
export function DeliverItemButton({ itemId, onDone }: { itemId: number; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);

  const deliver = async () => {
    setBusy(true);
    try {
      await markItemDelivered(itemId);
      onDone?.();
    } catch (err) {
      toast.error(errorText(err, 'No se pudo marcar como entregado'));
      // A 409 means someone else already moved it: refresh either way.
      onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void deliver()}>
      <CheckCheck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
      Entregado
    </Button>
  );
}

/** Flexible post-KDS actions for an item: [Retirar] + [Entregado] when ready, [Entregado] when picked_up. */
export function ComandaItemActions({
  itemId,
  status,
  onDone,
}: {
  itemId: number;
  status: PrepStatus;
  onDone?: () => void;
}) {
  if (status !== 'ready' && status !== 'picked_up') return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {status === 'ready' && <PickupItemButton itemId={itemId} onDone={onDone} />}
      <DeliverItemButton itemId={itemId} onDone={onDone} />
    </div>
  );
}
