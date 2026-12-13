import type { Metadata } from 'next';
import { Geist_Mono, Inter_Tight } from 'next/font/google';
import { Toaster } from 'sonner';

import './globals.css';
import { ThemeSync } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';

const interTight = Inter_Tight({ subsets: ['latin'], variable: '--font-sans' });
const fontMono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Tano - Sistemas para bar',
  description: 'Sistema POS multi-barra para gestión de turnos, bebidas y cobros',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={cn('antialiased', fontMono.variable, 'font-sans', interTight.variable)}
    >
      <body>
        <ThemeSync />
        {children}
        <Toaster richColors closeButton position="bottom-center" duration={3500} />
      </body>
    </html>
  );
}
