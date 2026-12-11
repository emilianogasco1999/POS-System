'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { platformLoginSchema } from '@tano/shared';
import { Button } from '@/components/ui/button';
import { platformErrorInfo, platformLogin } from '@/core/api/platform';
import { Field } from '@/components/platform/platform-ui';

export default function PlatformLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = platformLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') next.email = 'Ingresa un email válido';
        if (issue.path[0] === 'password') next.password = 'Ingresa la contraseña';
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await platformLogin(parsed.data);
      router.replace('/platform');
    } catch (err) {
      const { status } = platformErrorInfo(err);
      setFormError(
        status === 401
          ? 'Email o contraseña incorrectos'
          : status === 429
            ? 'Demasiados intentos. Espera unos minutos antes de volver a intentar.'
            : 'No se pudo iniciar sesión. Intenta nuevamente.',
      );
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6 rounded-3xl bg-card p-6 shadow-sm ring-1 ring-border sm:p-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-xl font-extrabold text-primary-foreground">
            T
          </span>
          <div>
            <h1 className="text-lg font-bold leading-tight tracking-tight">Tano · Plataforma</h1>
            <p className="text-sm text-muted-foreground">Acceso para el equipo de Tano</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field
            id="platform-email"
            label="Email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
          <Field
            id="platform-password"
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
          />
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? 'Ingresando…' : 'Ingresar'}
          </Button>
        </form>
      </div>
    </div>
  );
}
