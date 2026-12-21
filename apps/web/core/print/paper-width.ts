'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { PAPER_WIDTHS_MM, type PaperWidthMm } from '@tano/shared';

interface PaperWidthState {
  paperWidthMm: PaperWidthMm;
  setPaperWidthMm: (width: PaperWidthMm) => void;
}

/**
 * Thermal paper width of the printer connected to THIS device. It lives in the browser (not in the database)
 * because the printer is physical and belongs to one terminal: two terminals of the same bar can have a 58 mm
 * and an 80 mm printer.
 */
export const usePaperWidth = create<PaperWidthState>()(
  persist(
    (set) => ({
      paperWidthMm: 80,
      setPaperWidthMm: (paperWidthMm) => set({ paperWidthMm }),
    }),
    {
      name: 'tano.receipt.paper-width',
      storage: createJSONStorage(() => localStorage),
      // A tampered or old value must never reach the layout.
      merge: (persisted, current) => {
        const width = (persisted as Partial<PaperWidthState> | undefined)?.paperWidthMm;
        return { ...current, paperWidthMm: PAPER_WIDTHS_MM.find((w) => w === width) ?? current.paperWidthMm };
      },
    },
  ),
);
