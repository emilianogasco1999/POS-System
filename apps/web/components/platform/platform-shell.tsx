'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  PLATFORM_LOGIN_PATH,
  fetchPlatformMe,
  platformLogout,
  type PlatformAdmin,
} from '@/core/api/platform';

const PlatformAdminContext = createContext<PlatformAdmin | null>(null);

export function usePlatformAdmin(): PlatformAdmin | null {
  return useContext(PlatformAdminContext);
}

/**
 * Frame of the platform section. Independent from PosShell and the POS store:
 * the login page renders bare; every other page checks the session first (the
 * 401 interceptor of platformClient sends anonymous visitors to the login).
 */
export function PlatformShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === PLATFORM_LOGIN_PATH;
  const [admin, setAdmin] = useState<PlatformAdmin | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [sessionError, setSessionError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isLogin) return;
    let cancelled = false;
    fetchPlatformMe()
      .then((me) => {
        if (!cancelled) setAdmin(me);
      })
      .catch((err) => {
        // 401 is handled by the interceptor; anything else (rate limit, network) must not leave a blank screen.
        if (!cancelled && err?.response?.status !== 401) setSessionError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isLogin, attempt]);

  if (isLogin) return <>{children}</>;

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await platformLogout();
    } catch {
      // Leave anyway: the cookie expires on its own and the login page is public.
    }
    router.replace(PLATFORM_LOGIN_PATH);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 lg:px-6">
          <Link href="/platform" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-base font-semibold text-primary-foreground">
              T
            </span>
            <span className="whitespace-nowrap text-base font-semibold">Tano · Plataforma</span>
          </Link>
          <div className="flex items-center gap-2">
            {admin && <span className="hidden text-sm text-muted-foreground sm:inline">{admin.name}</span>}
            <ThemeToggle />
            <Button variant="outline" onClick={handleLogout} disabled={loggingOut} aria-label="Cerrar sesión">
              <LogOut />
              <span className="hidden sm:inline">Cerrar sesión</span>
            </Button>
          </div>
        </div>
      </header>
      <PlatformAdminContext.Provider value={admin}>
        <main className="mx-auto max-w-6xl px-4 py-6 lg:px-6">{admin ? children : sessionError ? <SessionError onRetry={() => {
                setSessionError(false);
                setAttempt((n) => n + 1);
              }} /> : <SessionLoading />}</main>
      </PlatformAdminContext.Provider>
    </div>
  );
}

function SessionError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="space-y-3 py-10 text-center">
      <p className="text-sm text-muted-foreground">No se pudo verificar tu sesión. Tu sesión sigue abierta.</p>
      <Button variant="outline" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

function SessionLoading() {
  return <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>;
}
