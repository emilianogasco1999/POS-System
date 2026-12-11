import type { Metadata } from 'next';
import { PlatformShell } from '@/components/platform/platform-shell';

export const metadata: Metadata = {
  title: 'Tano · Plataforma',
  robots: { index: false, follow: false },
};

export default function PlatformLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PlatformShell>{children}</PlatformShell>;
}
