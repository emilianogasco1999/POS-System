'use client';

import { Toaster } from 'sonner';
import { useThemeStore } from '@/core/store/theme.store';

/** Sonner toaster that follows the app theme (the store drives the `dark` class). */
export function AppToaster() {
  const theme = useThemeStore((s) => s.theme);
  return <Toaster theme={theme} richColors closeButton position="bottom-center" duration={3500} />;
}
