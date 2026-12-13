'use client';

import { useState } from 'react';
import { createPlatformAdminProfileSchema, resetProfilePinSchema } from '@tano/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import {
  createPlatformTenantAdmin,
  platformErrorInfo,
  resetPlatformProfilePin,
  type PlatformProfileRow,
} from '@/core/api/platform';
import { Field, PIN_ERROR, PIN_HINT, PIN_MISMATCH, PinGenerator, digitsOnly, generatePin } from './platform-ui';

interface DialogProps {
  tenantId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful change so the page can reload its data. */
  onDone: () => void;
}

export function AddAdminDialog({ tenantId, open, onOpenChange, onDone }: DialogProps) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [generated, setGenerated] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; pin?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  const handleGenerate = () => {
    const next = generatePin();
    setPin(next);
    setConfirm(next);
    setGenerated(next);
    setErrors((prev) => ({ ...prev, pin: undefined, confirm: undefined }));
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName('');
      setPin('');
      setConfirm('');
      setGenerated(null);
      setErrors({});
    }
    onOpenChange(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = createPlatformAdminProfileSchema.safeParse({ name, pin });
    const next: typeof errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'name') next.name = 'Ingresa el nombre (máx. 80 caracteres)';
        if (issue.path[0] === 'pin') next.pin = PIN_ERROR;
      }
    }
    if (pin !== confirm) next.confirm = PIN_MISMATCH;
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const profile = await createPlatformTenantAdmin(tenantId, parsed.data);
      toast.success(`Administrador "${profile.name}" agregado`);
      handleOpenChange(false);
      onDone();
    } catch (err) {
      const { status, code } = platformErrorInfo(err);
      toast.error(
        code === 'ADMIN_LIMIT_REACHED'
          ? 'El plan de este bar ya alcanzó su tope de administradores'
          : status === 409
          ? 'El bar no tiene el rol Administrador'
          : status === 404
            ? 'El bar ya no existe'
            : 'No se pudo agregar el administrador',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Agregar administrador"
      description="Crea un perfil con rol Administrador para este bar."
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="admin-name" label="Nombre" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
        <Field
          id="admin-pin"
          label="PIN"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={pin}
          onChange={(e) => {
            setPin(digitsOnly(e.target.value));
            setGenerated(null);
          }}
          error={errors.pin}
          hint={PIN_HINT}
        />
        <Field
          id="admin-pin-confirm"
          label="Confirmar PIN"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => {
            setConfirm(digitsOnly(e.target.value));
            setGenerated(null);
          }}
          error={errors.confirm}
        />
        <PinGenerator generated={generated} onGenerate={handleGenerate} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Agregar'}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

export function ResetPinDialog({
  tenantId,
  profile,
  onClose,
  onDone,
}: {
  tenantId: number;
  profile: PlatformProfileRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ pin?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  const close = () => {
    setPin('');
    setConfirm('');
    setErrors({});
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const parsed = resetProfilePinSchema.safeParse({ pin });
    const next: typeof errors = {};
    if (!parsed.success) next.pin = PIN_ERROR;
    if (pin !== confirm) next.confirm = PIN_MISMATCH;
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await resetPlatformProfilePin(tenantId, profile.id, parsed.data.pin);
      toast.success(`PIN de "${profile.name}" blanqueado`);
      close();
      onDone();
    } catch (err) {
      toast.error(platformErrorInfo(err).status === 404 ? 'El perfil ya no existe' : 'No se pudo blanquear el PIN');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={profile !== null}
      onOpenChange={(open) => !open && close()}
      title="Blanquear PIN"
      description={
        profile
          ? `Define un PIN nuevo para "${profile.name}". Se borran los intentos fallidos y el bloqueo, y el perfil se desconecta de los dispositivos donde estaba en uso: vuelven al selector de perfiles.`
          : undefined
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field
          id="reset-pin"
          label="Nuevo PIN"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={pin}
          onChange={(e) => setPin(digitsOnly(e.target.value))}
          error={errors.pin}
          hint={PIN_HINT}
        />
        <Field
          id="reset-pin-confirm"
          label="Confirmar PIN"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(digitsOnly(e.target.value))}
          error={errors.confirm}
        />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Blanquear PIN'}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
