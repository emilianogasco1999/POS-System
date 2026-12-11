'use client';

import { useEffect, useState } from 'react';
import type { PinAuthorizationInput } from '@tano/shared';
import { ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { apiClient } from '@/core/api/api.client';
import { authErrorMessage } from '@/core/api/auth-errors';

interface ProfileOption {
  id: number;
  name: string;
  role: string;
}

export function PinOverrideDialog({
  open,
  onOpenChange,
  title = 'Autorización requerida',
  description = 'Tu rol actual no tiene permiso para esta acción. Ingresá el PIN de un supervisor autorizado.',
  onAuthorize,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onAuthorize: (authorization: PinAuthorizationInput) => Promise<void>;
}) {
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [profileId, setProfileId] = useState<number | ''>('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setPin('');
      setError(null);
      return;
    }
    apiClient
      .get<{ data: ProfileOption[] }>('/api/profiles')
      .then((res) => {
        setProfiles(res.data.data);
        if (res.data.data[0]) setProfileId(res.data.data[0].id);
      })
      .catch(() => setError('No se pudieron cargar los usuarios'));
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileId || !/^\d{4,6}$/.test(pin)) {
      setError('Seleccioná un usuario e ingresá un PIN de 4 a 6 dígitos.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onAuthorize({ profileId: Number(profileId), pin });
      onOpenChange(false);
    } catch (err: unknown) {
      setError(
        authErrorMessage(err, 'pin') ??
          (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
          'No se pudo autorizar con ese PIN.',
      );
      setPin('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      headerIcon={
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <ShieldAlert className="h-5 w-5" />
        </div>
      }
      className="sm:max-w-sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pin-override-profile">Usuario autorizante</Label>
          <select
            id="pin-override-profile"
            name="profileId"
            value={profileId}
            onChange={(e) => setProfileId(Number(e.target.value))}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.role})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pin-override-pin">PIN (4 a 6 dígitos)</Label>
          <Input
            id="pin-override-pin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
              if (error) setError(null);
            }}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={error ? 'pin-override-error' : undefined}
            placeholder="••••"
          />
          {error && (
            <p id="pin-override-error" role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Verificando...' : 'Autorizar'}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
