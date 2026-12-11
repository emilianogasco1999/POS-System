'use client';

import { useState } from 'react';
import { HandPlatter } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { markItemDelivered } from '@/components/kds/kds-api';
import { errorText } from '@/core/api/payments';

/** "Entregado" button for an item that is ready to take to the table (prepStatus 'ready'). */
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
      <HandPlatter className="mr-1.5 h-4 w-4" aria-hidden />
      Entregado
    </Button>
  );
}
