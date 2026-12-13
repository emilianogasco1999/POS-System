'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink, KeyRound, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AddAdminDialog, ResetPinDialog } from '@/components/platform/pin-dialogs';
import { PlanBadge, StatusBadge, formatDate } from '@/components/platform/platform-ui';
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
        <Link href="/platform" className="text-sm font-medium text-primary hover:underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  if (!detail) return <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>;

  const { tenant, profiles } = detail;
  const menuPath = `/m/${tenant.slug}`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/platform" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          Bares
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight">{tenant.businessName}</h1>
          <PlanBadge plan={tenant.plan} />
          <StatusBadge status={tenant.subscriptionStatus} />
        </div>
      </div>

      <section className="rounded-2xl bg-card p-4 ring-1 ring-border sm:p-6">
        <h2 className="mb-3 text-sm font-semibold">Datos del bar</h2>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Email de acceso" value={tenant.email} />
          <Item label="Slug" value={<span className="font-mono text-xs">{tenant.slug}</span>} />
          <Item
            label="Carta pública"
            value={
              <a href={menuPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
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

        <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card ring-1 ring-border">
          {profiles.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 space-y-1">
                <p className="truncate text-sm font-semibold">{p.name}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{p.role}</span>
                  <Badge variant={p.isActive ? 'outline' : 'secondary'}>{p.isActive ? 'Activo' : 'Inactivo'}</Badge>
                  {p.locked && <Badge variant="destructive">Bloqueado</Badge>}
                  <span>
                    {p.failedPinAttempts} {p.failedPinAttempts === 1 ? 'intento fallido' : 'intentos fallidos'}
                  </span>
                </div>
              </div>
              <Button variant="outline" onClick={() => setResetTarget(p)}>
                <KeyRound />
                Blanquear PIN
              </Button>
            </li>
          ))}
          {profiles.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Este bar no tiene perfiles.</li>}
        </ul>
      </section>

      <AddAdminDialog tenantId={tenant.id} open={addOpen} onOpenChange={setAddOpen} onDone={load} />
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
