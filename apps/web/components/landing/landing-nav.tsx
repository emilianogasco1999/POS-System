import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from 'cn';

export function LandingNav() {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 h-14 flex items-center justify-between px-5 md:px-8 bg-background/88 backdrop-blur-md border-b border-border">
      <Link href="/" className="flex items-center gap-2 text-foreground no-underline" aria-label="Tano inicio">
        <div className="w-7 h-7 bg-primary rounded-lg flex items-center justify-center shrink-0 text-sm font-semibold text-primary-foreground" aria-hidden>
          T
        </div>
        <span className="text-lg font-semibold">Tano</span>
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
