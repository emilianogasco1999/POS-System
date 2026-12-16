import Link from 'next/link';

export function LandingFooter() {
  return (
    <footer className="border-t border-border py-10 px-5 md:px-8">
      <div className="max-w-[1100px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="flex flex-col md:flex-row items-start md:items-center gap-5 md:gap-6">
          <span className="text-sm font-semibold text-muted-foreground">Tano — Sistemas para bar</span>
          <ul className="flex gap-5 list-none" role="list">
            {[
              { href: '#servicios', label: 'Servicios' },
              { href: '#planes', label: 'Planes' },
              { href: '#contacto', label: 'Contacto' },
            ].map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="text-[13px] text-muted-foreground/70 hover:text-muted-foreground transition-colors no-underline"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <span className="text-[13px] text-muted-foreground/70">© 2026 Tano. Todos los derechos reservados.</span>
      </div>
    </footer>
  );
}
