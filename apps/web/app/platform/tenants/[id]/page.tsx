'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink, KeyRound, Pencil, Settings2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AddAdminDialog, ResetPinDialog } from '@/components/platform/pin-dialogs';
import { CancelTenantDialog, EditTenantDialog, ProfileManageDialog, SubscriptionDialog } from '@/components/platform/tenant-dialogs';
import { ExpiredBadge, PlanBadge, StatusBadge, formatDate, formatDay } from '@/components/platform/platform-ui';
import {
  fetchPlatformTenant,
  platformErrorInfo,
  type PlatformProfileRow,
  type PlatformTenantDetail,
} from '@/core/api/platform';

export default function PlatformTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const tenantId = Number(params.id);

  const [detail, setDetail] = useState<PlatformTenantDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const validId = Number.isInteger(tenantId) && tenantId > 0;
  const notFound = missing || !validId;
  const [addOpen, setAddOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<PlatformProfileRow | null>(null);
  const [manageTarget, setManageTarget] = useState<PlatformProfileRow | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const load = useCallback(async () => {
    if (!validId) return;
    try {
      setDetail(await fetchPlatformTenant(tenantId));
    } catch (err) {
      const { status } = platformErrorInfo(err);
      if (status === 404 || status === 400) setMissing(true);
      else if (status !== 401) toast.error('No se pudo cargar el bar');
    }
  }, [tenantId, validId]);

  useEffect(() => {
    // Data fetch on mount; state is set after the awaited request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (notFound) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">No se encontró el bar.</p>
        <Link href="/platform" className="text-sm font-medium text-primary-ink hover:underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  if (!detail) return <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>;

  const { tenant, profiles, roles } = detail;
  const menuPath = `/m/${tenant.slug}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/platform" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          Bares
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">{tenant.businessName}</h1>
          <PlanBadge plan={tenant.plan} />
          <StatusBadge status={tenant.subscriptionStatus} />
          <ExpiredBadge endsAt={tenant.subscriptionEndsAt} />
        </div>
      </div>

      <section className="rounded-xl bg-card p-4 border border-border sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Suscripción</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setSubscriptionOpen(true)}>
              <Settings2 />
              Cambiar plan, estado o fechas
            </Button>
            <Button variant={tenant.subscriptionStatus === 'cancelled' ? 'default' : 'outline'} size="sm" onClick={() => setCancelOpen(true)}>
              {tenant.subscriptionStatus === 'cancelled' ? 'Reactivar' : 'Dar de baja'}
            </Button>
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Plan" value={<PlanBadge plan={tenant.plan} />} />
          <Item label="Estado" value={<StatusBadge status={tenant.subscriptionStatus} />} />
          <Item label="Inicio" value={tenant.subscriptionStartsAt ? formatDay(tenant.subscriptionStartsAt) : 'Sin definir'} />
          <Item
            label="Vencimiento"
            value={
              <span className="inline-flex items-center gap-2">
                {tenant.subscriptionEndsAt ? formatDay(tenant.subscriptionEndsAt) : 'Sin definir'}
                <ExpiredBadge endsAt={tenant.subscriptionEndsAt} />
              </span>
            }
          />
        </dl>
        {tenant.internalNotes && (
          <p className="mt-3 whitespace-pre-line rounded-xl bg-secondary px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Notas internas: </span>
            {tenant.internalNotes}
          </p>
        )}
      </section>

      <section className="rounded-xl bg-card p-4 border border-border sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Datos del bar</h2>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <Pencil />
            Editar
          </Button>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Email de acceso" value={tenant.email} />
          <Item label="Slug" value={<span className="font-mono text-xs">{tenant.slug}</span>} />
          <Item
            label="Carta pública"
            value={
              <a href={menuPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary-ink hover:underline">
                {menuPath}
                <ExternalLink className="size-3.5" />
              </a>
            }
          />
          <Item label="WhatsApp" value={tenant.whatsappNumber ?? 'Sin cargar'} />
          <Item label="Cajas" value={`${tenant.cashRegistersCount} de ${tenant.maxCashRegisters}`} />
          <Item label="Alta" value={formatDate(tenant.createdAt)} />
        </dl>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Perfiles ({profiles.length})</h2>
            <p className="text-xs text-muted-foreground">
              Administradores: {tenant.adminCount} de {tenant.maxAdmins} del plan
              {tenant.adminCount >= tenant.maxAdmins ? ' (completo)' : ''}
            </p>
          </div>
          <Button onClick={() => setAddOpen(true)} disabled={tenant.adminCount >= tenant.maxAdmins}>
            <UserPlus />
            Agregar administrador
          </Button>
        </div>

        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card border border-border">
          {profiles.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 space-y-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{p.role}</span>
                  {p.isActive ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-1.5 rounded-full bg-success" aria-hidden />
                      Activo
                    </span>
                  ) : (
                    <Badge variant="secondary">Inactivo</Badge>
                  )}
                  {p.locked && <Badge variant="destructive">Bloqueado</Badge>}
                  <span>
                    {p.failedPinAttempts} {p.failedPinAttempts === 1 ? 'intento fallido' : 'intentos fallidos'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setManageTarget(p)}>
                  <Settings2 />
                  Administrar
                </Button>
                <Button variant="outline" size="sm" onClick={() => setResetTarget(p)}>
                  <KeyRound />
                  Blanquear PIN
                </Button>
              </div>
            </li>
          ))}
          {profiles.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Este bar no tiene perfiles.</li>}
        </ul>
      </section>

      <AddAdminDialog tenantId={tenant.id} open={addOpen} onOpenChange={setAddOpen} onDone={load} />
      <EditTenantDialog key={`edit-${tenant.id}-${editOpen}`} tenant={tenant} open={editOpen} onOpenChange={setEditOpen} onDone={load} />
      <SubscriptionDialog key={`sub-${tenant.id}-${subscriptionOpen}`} tenant={tenant} open={subscriptionOpen} onOpenChange={setSubscriptionOpen} onDone={load} />
      <CancelTenantDialog tenant={tenant} open={cancelOpen} onOpenChange={setCancelOpen} onDone={load} />
      <ProfileManageDialog
        key={`manage-${manageTarget?.id ?? 0}`}
        tenantId={tenant.id}
        profile={manageTarget}
        roles={roles}
        adminFull={tenant.adminCount >= tenant.maxAdmins}
        maxAdmins={tenant.maxAdmins}
        onClose={() => setManageTarget(null)}
        onDone={load}
      />
      <ResetPinDialog tenantId={tenant.id} profile={resetTarget} onClose={() => setResetTarget(null)} onDone={load} />
    </div>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-all font-medium">{value}</dd>
    </div>
  );
}
