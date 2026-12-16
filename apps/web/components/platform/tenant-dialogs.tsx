'use client';

import { useState } from 'react';
import { SUBSCRIPTION_STATUS, MAX_ADMINS_BY_PLAN, type SubscriptionStatus, type TenantPlan } from '@tano/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { DialogCancelButton, ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { PlanSelector } from '@/components/platform/plan-selector';
import { Field } from '@/components/platform/platform-ui';
import {
  platformErrorInfo,
  updatePlatformProfile,
  updatePlatformTenant,
  type PlatformProfileRow,
  type PlatformTenantDetail,
} from '@/core/api/platform';

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: 'Prueba',
  active: 'Activo',
  past_due: 'Pago vencido',
  cancelled: 'Cancelado',
};


type Tenant = PlatformTenantDetail['tenant'];

/** Name, WhatsApp, register limit and internal notes. */
export function EditTenantDialog({
  tenant,
  open,
  onOpenChange,
  onDone,
}: {
  tenant: Tenant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const initial = {
    businessName: tenant.businessName,
    whatsapp: tenant.whatsappNumber ?? '',
    registers: String(tenant.maxCashRegisters),
    notes: tenant.internalNotes ?? '',
  };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setForm(initial);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const registers = Number(form.registers);
    if (!form.businessName.trim()) return setError('Ingresá el nombre del bar');
    if (!Number.isInteger(registers) || registers < 1 || registers > 20) return setError('El tope de cajas va de 1 a 20');
    setSaving(true);
    try {
      await updatePlatformTenant(tenant.id, {
        businessName: form.businessName,
        whatsappNumber: form.whatsapp.trim() === '' ? null : form.whatsapp.trim(),
        maxCashRegisters: registers,
        internalNotes: form.notes.trim() === '' ? null : form.notes,
      });
      toast.success('Datos del bar actualizados');
      onOpenChange(false);
      onDone();
    } catch (err) {
      const { code, status } = platformErrorInfo(err);
      setError(
        code === 'CASH_REGISTERS_OVER_LIMIT'
          ? `El bar ya tiene ${tenant.cashRegistersCount} ${tenant.cashRegistersCount === 1 ? 'caja creada' : 'cajas creadas'}: el tope no puede ser menor.`
          : status === 400
            ? 'Revisá los datos: el WhatsApp va solo con dígitos, con código de país (ej. 5493815551234).'
            : 'No se pudo guardar',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Editar datos del bar"
      description="El email de acceso y la dirección de la carta no se cambian desde acá."
      confirmClose={dirty}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="edit-name" label="Nombre del bar" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
        <Field
          id="edit-whatsapp"
          label="WhatsApp"
          inputMode="numeric"
          value={form.whatsapp}
          onChange={(e) => setForm({ ...form, whatsapp: e.target.value.replace(/\D/g, '') })}
          hint="Solo dígitos, con código de país. Vacío para quitarlo."
        />
        <Field
          id="edit-registers"
          label="Tope de cajas"
          type="number"
          inputMode="numeric"
          min={1}
          max={20}
          value={form.registers}
          onChange={(e) => setForm({ ...form, registers: e.target.value })}
          hint={`Hoy tiene ${tenant.cashRegistersCount} ${tenant.cashRegistersCount === 1 ? 'creada' : 'creadas'}.`}
        />
        <div className="space-y-1.5">
          <Label htmlFor="edit-notes">Notas internas</Label>
          <Textarea id="edit-notes" rows={3} maxLength={2000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Solo las ve el equipo de Tano" />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <DialogCancelButton />
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/** Plan, status and the (informational) subscription dates. */
export function SubscriptionDialog({
  tenant,
  open,
  onOpenChange,
  onDone,
}: {
  tenant: Tenant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const initial = {
    plan: tenant.plan as TenantPlan,
    status: tenant.subscriptionStatus,
    startsAt: tenant.subscriptionStartsAt ?? '',
    endsAt: tenant.subscriptionEndsAt ?? '',
  };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setForm(initial);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.startsAt && form.endsAt && form.endsAt < form.startsAt) {
      return setError('El vencimiento no puede ser anterior al inicio');
    }
    setSaving(true);
    try {
      await updatePlatformTenant(tenant.id, {
        plan: form.plan,
        subscriptionStatus: form.status,
        subscriptionStartsAt: form.startsAt || null,
        subscriptionEndsAt: form.endsAt || null,
      });
      toast.success('Suscripción actualizada');
      onOpenChange(false);
      onDone();
    } catch {
      setError('No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const planChanged = form.plan !== tenant.plan;
  const keepsExtraAdmins = planChanged && tenant.adminCount > MAX_ADMINS_BY_PLAN[form.plan];

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Suscripción"
      description="Plan, estado y fechas. El vencimiento es solo informativo: no bloquea al bar."
      className="sm:max-w-2xl"
      confirmClose={dirty}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <PlanSelector value={form.plan} onChange={(plan) => setForm({ ...form, plan })} />
        {planChanged && (
          <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
            El cambio de plan se aplica enseguida: el bar gana o pierde acceso a las funciones de cada plan.
            {keepsExtraAdmins &&
              ` Tiene ${tenant.adminCount} administradores: se conservan, pero no podrá sumar más hasta bajar de ${MAX_ADMINS_BY_PLAN[form.plan]}.`}
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="sub-status">Estado</Label>
          <Select id="sub-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as SubscriptionStatus })}>
            {SUBSCRIPTION_STATUS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          {form.status === 'cancelled' && (
            <p className="text-xs text-destructive">Cancelado: el bar no podrá iniciar sesión y su carta pública deja de mostrarse.</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sub-start">Inicio</Label>
            <Input id="sub-start" type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sub-end">Vencimiento</Label>
            <Input id="sub-end" type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <DialogCancelButton />
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

/** Confirms dropping a bar (status Cancelado) or bringing it back (status Activo). */
export function CancelTenantDialog({
  tenant,
  open,
  onOpenChange,
  onDone,
}: {
  tenant: Tenant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const reactivating = tenant.subscriptionStatus === 'cancelled';

  const confirm = async () => {
    setSaving(true);
    try {
      await updatePlatformTenant(tenant.id, { subscriptionStatus: reactivating ? 'active' : 'cancelled' });
      toast.success(reactivating ? 'Bar reactivado' : 'Bar dado de baja');
      onOpenChange(false);
      onDone();
    } catch {
      toast.error('No se pudo actualizar el estado');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={reactivating ? 'Reactivar bar' : 'Dar de baja el bar'}
      description={
        reactivating
          ? `"${tenant.businessName}" vuelve a estar Activo: podrá iniciar sesión y su carta se muestra de nuevo.`
          : `"${tenant.businessName}" queda Cancelado: no podrá iniciar sesión y su carta pública deja de mostrarse. No se borra ningún dato y se puede reactivar.`
      }
      className="sm:max-w-sm"
    >
      <div className="flex justify-end gap-2 pt-1">
        <DialogCancelButton />
        <Button variant={reactivating ? 'default' : 'destructive'} onClick={confirm} disabled={saving}>
          {saving ? 'Guardando…' : reactivating ? 'Reactivar' : 'Dar de baja'}
        </Button>
      </div>
    </ResponsiveDialog>
  );
}

/** Switch a profile on or off, or change its role. */
export function ProfileManageDialog({
  tenantId,
  profile,
  roles,
  adminFull,
  maxAdmins,
  onClose,
  onDone,
}: {
  tenantId: number;
  profile: PlatformProfileRow | null;
  roles: PlatformTenantDetail['roles'];
  adminFull: boolean;
  maxAdmins: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [roleId, setRoleId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const current = roleId ?? profile?.roleId ?? 0;

  const run = async (input: { isActive?: boolean; roleId?: number }, message: string) => {
    if (!profile) return;
    setSaving(true);
    try {
      await updatePlatformProfile(tenantId, profile.id, input);
      toast.success(message);
      setRoleId(null);
      onClose();
      onDone();
    } catch (err) {
      const { code } = platformErrorInfo(err);
      toast.error(
        code === 'ADMIN_LIMIT_REACHED'
          ? `El plan permite ${maxAdmins} ${maxAdmins === 1 ? 'administrador' : 'administradores'} y ya están asignados`
          : 'No se pudo actualizar el perfil',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={Boolean(profile)}
      onOpenChange={(o) => {
        if (!o) {
          setRoleId(null);
          onClose();
        }
      }}
      title={profile ? `Administrar — ${profile.name}` : 'Administrar perfil'}
      description="Cambiá el rol o dejá al perfil sin acceso. Al desactivarlo, se desconecta de los dispositivos donde estaba."
      className="sm:max-w-sm"
    >
      {profile && (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="profile-role">Rol</Label>
            <Select id="profile-role" value={current} onChange={(e) => setRoleId(Number(e.target.value))}>
              {roles.map((r) => {
                const blocked = r.isSystem && adminFull && r.id !== profile.roleId;
                return (
                  <option key={r.id} value={r.id} disabled={blocked}>
                    {r.name}
                    {blocked ? ' (límite del plan)' : ''}
                  </option>
                );
              })}
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || current === profile.roleId}
              onClick={() => run({ roleId: current }, 'Rol actualizado')}
            >
              Guardar rol
            </Button>
          </div>
          <div className="space-y-1.5 border-t border-border pt-4">
            <p className="text-sm font-medium">{profile.isActive ? 'El perfil está activo' : 'El perfil está inactivo'}</p>
            <Button
              type="button"
              variant={profile.isActive ? 'destructive' : 'default'}
              size="sm"
              disabled={saving}
              onClick={() =>
                run({ isActive: !profile.isActive }, profile.isActive ? 'Perfil desactivado' : 'Perfil activado')
              }
            >
              {profile.isActive ? 'Desactivar perfil' : 'Activar perfil'}
            </Button>
            {profile.isActive && profile.role === 'Administrador' && (
              <p className="text-xs text-muted-foreground">Desactivar un administrador no libera su lugar en el plan.</p>
            )}
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
