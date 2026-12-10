'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { tenantLoginSchema, type TenantLoginInput } from '@tano/shared';
import { Building2, Check, ChevronDown, ChevronUp, Delete, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ThemeToggle } from '@/components/theme-toggle';
import { apiClient } from '@/core/api/api.client';
import {
  usePosStore,
  type ActiveProfile,
  type ActiveTenant,
} from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

interface ProfileOption {
  id: number;
  name: string;
  role: 'admin' | 'barra';
}

export default function LoginPage() {
  const router = useRouter();
  const { tenant, setTenant, setProfile, disconnectTenant } = usePosStore();

  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [selected, setSelected] = useState<ProfileOption | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const tenantForm = useForm<TenantLoginInput>({
    resolver: zodResolver(tenantLoginSchema),
    defaultValues: { email: 'demo@tano.local', password: '' },
  });

  // Load cashier profiles once a Tenant is connected
  useEffect(() => {
    if (!tenant) {
      setProfiles([]);
      setSelected(null);
      return;
    }
    apiClient
      .get<{ data: ProfileOption[] }>('/api/profiles')
      .then((res) => {
        setProfiles(res.data.data);
        if (res.data.data[0]) setSelected(res.data.data[0]);
      })
      .catch(() => {
        toast.error('No se pudieron cargar los perfiles del local');
      });
  }, [tenant]);

  const handleTenantSubmit = async (values: TenantLoginInput) => {
    try {
      const res = await apiClient.post<{ data: ActiveTenant }>('/api/tenants/login', values);
      setTenant(res.data.data);
      toast.success(`Local conectado: ${res.data.data.businessName}`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Credenciales inválidas';
      toast.error(msg);
    }
  };

  const handleDigit = useCallback((d: string) => {
    setPin((prev) => (prev.length < 6 ? prev + d : prev));
  }, []);

  const handleBackspace = useCallback(() => {
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const handlePinSubmit = useCallback(async () => {
    if (!selected) {
      toast.error('Selecciona un perfil de cajero');
      return;
    }
    if (pin.length < 4) {
      toast.error('Ingresa tu PIN de 4 a 6 dígitos');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.post<{ data: ActiveProfile }>('/api/profiles/pin-login', {
        profileId: selected.id,
        pin,
      });
      setProfile(res.data.data);
      toast.success(`Bienvenido, ${res.data.data.name}`);
      router.push('/cash-registers');
    } catch {
      toast.error('PIN incorrecto. Intenta nuevamente.');
      setPin('');
    } finally {
      setLoading(false);
    }
  }, [pin, router, selected, setProfile]);

  // Physical keyboard support for PIN entry (0-9, Backspace, Enter)
  useEffect(() => {
    if (!tenant || dropdownOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (target !== pinInputRef.current) return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length >= 4 && !loading) {
        e.preventDefault();
        void handlePinSubmit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tenant, dropdownOpen, handleDigit, handleBackspace, handlePinSubmit, pin.length, loading]);

  return (
    <div className="flex min-h-screen flex-col bg-card lg:grid lg:grid-cols-12 lg:p-6">
      {/* Mobile Compact Brand Header */}
      <div className="flex items-center justify-between bg-primary px-5 py-6 text-primary-foreground lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 text-base font-extrabold">
            P
          </div>
          <span className="text-lg font-bold tracking-tight">Tano</span>
        </div>
        <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
          {tenant ? tenant.businessName : 'POS Móvil'}
        </span>
      </div>

      {/* Desktop Left Orange Brand Hero */}
      <section className="hidden flex-col justify-between rounded-3xl bg-primary p-12 text-primary-foreground lg:col-span-6 lg:flex xl:col-span-7">
        <div className="space-y-2">
          <p className="text-4xl font-normal leading-tight tracking-tight xl:text-5xl">
            Transforma Tu
            <br />
            Negocio con
          </p>
          <div className="flex items-center gap-3 pt-1">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 text-2xl font-extrabold">
              P
            </div>
            <span className="text-4xl font-bold tracking-tight xl:text-5xl">Tano</span>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-white/25 bg-white/15 p-6 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">
              {tenant ? `${tenant.businessName} · Terminal #01` : 'Vista de Caja en Vivo · Terminal #01'}
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-600">
              ● En línea
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Ventas de Hoy', '$284.500'],
              ['Órdenes Activas', '18 Comandas'],
              ['Cobro Prom.', '14 seg'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-white p-3.5 text-zinc-950">
                <p className="text-[11px] font-medium text-zinc-500">{label}</p>
                <p className="mt-1 text-lg font-bold">{value}</p>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white p-3.5 text-zinc-950">
            <div>
              <p className="text-xs font-semibold">Orden #1042 · Barra Principal</p>
              <p className="text-[11px] text-zinc-500">
                Fernet con Coca ×2, Gin Tonic Clásico ×1
              </p>
            </div>
            <span className="text-base font-bold text-primary">$14.200</span>
          </div>
        </div>

        <p className="text-sm text-white/90">
          Tu camino hacia cobros más rápidos y una operación ágil comienza aquí.
        </p>
      </section>

      {/* Right Auth Column */}
      <section className="flex flex-1 flex-col items-center justify-between px-5 py-8 lg:col-span-6 lg:px-12 xl:col-span-5">
        <div className="flex w-full max-w-md items-center justify-between">
          {tenant ? (
            <button
              type="button"
              onClick={() => {
                void apiClient.post('/api/tenants/logout').catch(() => undefined);
                disconnectTenant();
                setPin('');
              }}
              className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cambiar local ({tenant.businessName})
            </button>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">Paso 1 de 2 · Local</span>
          )}
          <ThemeToggle />
        </div>

        {/* STEP 1: TENANT LOGIN (Email + Password) */}
        {!tenant ? (
          <div className="my-auto w-full max-w-md space-y-6 py-8">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Building2 className="h-6 w-6" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Ingresar al Local</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Iniciá sesión con la cuenta principal de tu bar para habilitar los turnos.
              </p>
            </div>

            <form
              onSubmit={tenantForm.handleSubmit(handleTenantSubmit)}
              className="space-y-4 rounded-2xl border border-border bg-background p-5"
            >
              <div className="space-y-1.5">
                <Label htmlFor="tenant-email">Correo del local</Label>
                <Input
                  id="tenant-email"
                  type="email"
                  placeholder="demo@tano.local"
                  {...tenantForm.register('email')}
                />
                {tenantForm.formState.errors.email && (
                  <p className="text-xs text-destructive">
                    {tenantForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tenant-password">Contraseña</Label>
                <Input
                  id="tenant-password"
                  type="password"
                  placeholder="••••••••"
                  {...tenantForm.register('password')}
                />
                {tenantForm.formState.errors.password && (
                  <p className="text-xs text-destructive">
                    {tenantForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <p className="text-center text-xs text-muted-foreground">
                Demo: <span className="font-mono font-semibold text-foreground">demo@tano.local</span> /{' '}
                <span className="font-mono font-semibold text-foreground">admin1234</span>
              </p>

              <Button
                type="submit"
                disabled={tenantForm.formState.isSubmitting}
                className="h-11 w-full rounded-xl text-sm font-semibold"
              >
                {tenantForm.formState.isSubmitting ? 'Conectando...' : 'Conectar Local'}
              </Button>
            </form>
          </div>
        ) : (
          /* STEP 2: CASHIER PIN LOGIN (Physical keyboard + Touch keypad) */
          <div className="w-full max-w-md space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 hidden h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-extrabold text-primary-foreground lg:flex">
                P
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Acceso de Cajero</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {tenant.businessName} · Seleccioná tu perfil e ingresá tu PIN.
              </p>
            </div>

            {/* Cashier Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                className={cn(
                  'flex h-16 w-full items-center justify-between rounded-xl border bg-card px-3.5 text-left transition-colors',
                  dropdownOpen ? 'border-primary ring-2 ring-primary/15' : 'border-border',
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
                    {(selected?.name ?? '??').slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-semibold">
                      {selected?.name ?? 'Cargando perfiles...'}
                    </p>
                    <p className="text-xs capitalize text-muted-foreground">
                      Rol: {selected?.role ?? '—'} · Turno activo
                    </p>
                  </div>
                </div>
                {dropdownOpen ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </button>

              {dropdownOpen && profiles.length > 0 && (
                <div className="absolute z-20 mt-2 w-full rounded-xl border border-border bg-card p-2 shadow-lg">
                  {profiles.map((p) => {
                    const isSel = selected?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelected(p);
                          setDropdownOpen(false);
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-2.5 text-left transition-colors',
                          isSel ? 'border border-primary bg-accent' : 'hover:bg-secondary',
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-xs font-bold text-white">
                            {p.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-semibold">{p.name}</p>
                            <p className="text-xs capitalize text-muted-foreground">Rol: {p.role}</p>
                          </div>
                        </div>
                        {isSel && <Check className="h-4 w-4 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-center text-xs text-muted-foreground">
              Escribí con tu teclado o tocá los números (Demo PIN:{' '}
              <span className="font-mono font-semibold text-foreground">123456</span>)
            </p>

            {/* Hidden numeric input for mobile keyboard + clickable 6 PIN boxes */}
            <div
              onClick={() => pinInputRef.current?.focus()}
              className="relative flex cursor-text items-center justify-center gap-2 sm:gap-3"
            >
              <input
                ref={pinInputRef}
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={pin}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setPin(digits);
                }}
                aria-label="Código PIN de cajero"
                className="sr-only"
              />
              {Array.from({ length: 6 }).map((_, idx) => {
                const filled = idx < pin.length;
                const active = idx === pin.length;
                return (
                  <div
                    key={idx}
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-xl border bg-card transition-all sm:h-13 sm:w-13',
                      active
                        ? 'border-2 border-primary'
                        : filled
                          ? 'border-foreground'
                          : 'border-border',
                    )}
                  >
                    {filled && <span className="h-2.5 w-2.5 rounded-full bg-foreground" />}
                  </div>
                );
              })}
            </div>

            {/* Numeric Keypad 3x4 */}
            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigit(d)}
                  className="flex h-13 items-center justify-center rounded-xl border border-border bg-card text-xl font-semibold transition-colors hover:bg-secondary active:scale-95"
                >
                  {d}
                </button>
              ))}
              <div />
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="flex h-13 items-center justify-center rounded-xl border border-border bg-card text-xl font-semibold transition-colors hover:bg-secondary active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Borrar"
                className="flex h-13 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-secondary active:scale-95"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <Button
              onClick={handlePinSubmit}
              disabled={loading || pin.length < 4}
              className="h-12 w-full rounded-xl text-base font-semibold"
            >
              {loading ? 'Validando...' : 'Iniciar Turno'}
            </Button>
          </div>
        )}

        <footer className="mt-6 flex w-full max-w-md items-center justify-between text-[11px] text-muted-foreground">
          <span>©2026 Tano - Sistemas para bar</span>
          <span>Privacidad · Términos y Condiciones</span>
        </footer>
      </section>
    </div>
  );
}
