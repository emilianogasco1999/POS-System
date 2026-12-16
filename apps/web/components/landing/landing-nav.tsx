import Link from 'next/link';
import { ReceiptText } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from 'cn';

export function LandingNav() {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 h-14 flex items-center justify-between px-5 md:px-8 bg-background/88 backdrop-blur-md border-b border-border">
      <Link href="/" className="flex items-center gap-2 text-foreground no-underline" aria-label="Tano inicio">
        <div className="w-7 h-7 bg-primary rounded-[7px] flex items-center justify-center shrink-0">
          <ReceiptText className="w-4 h-4 text-primary-foreground" strokeWidth={2.2} aria-hidden />
        </div>
        <span className="text-[17px] font-semibold tracking-tight">Tano</span>
      </Link>

      <ul className="hidden md:flex items-center gap-1 list-none" role="list">
        {[
          { href: '#servicios', label: 'Servicios' },
          { href: '#planes', label: 'Planes' },
          { href: '#canales', label: 'Canales' },
          { href: '#contacto', label: 'Contacto' },
        ].map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              className="text-sm text-muted-foreground hover:text-foreground hover:bg-muted px-3 py-1.5 rounded-md transition-colors no-underline"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-2 md:gap-3">
        <ThemeToggle />
        <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
          Iniciar sesión
        </Link>
        <Link href="#contacto" className={cn(buttonVariants({ size: 'sm' }))}>
          Pedir demo
        </Link>
      </div>
    </nav>
  );
}
