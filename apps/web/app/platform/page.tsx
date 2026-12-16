'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { buttonVariants } from '@/components/ui/button';
import { ExpiredBadge, PlanBadge, StatusBadge, formatDate } from '@/components/platform/platform-ui';
import { fetchPlatformTenants, type PlatformTenantRow } from '@/core/api/platform';
import { cn } from '@/lib/utils';

export default function PlatformTenantsPage() {
  const [tenants, setTenants] = useState<PlatformTenantRow[] | null>(null);

  useEffect(() => {
    fetchPlatformTenants()
      .then(setTenants)
      .catch((err) => {
        if (err?.response?.status !== 401) toast.error('No se pudo cargar el listado de bares');
        setTenants((prev) => prev ?? []);
      });
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Bares</h1>
          <p className="text-sm text-muted-foreground">
            {tenants ? `${tenants.length} ${tenants.length === 1 ? 'bar registrado' : 'bares registrados'}` : 'Cargando…'}
          </p>
        </div>
        <Link href="/platform/tenants/new" className={cn(buttonVariants())}>
          <Plus />
          Nuevo bar
        </Link>
      </div>

      {tenants && tenants.length === 0 && (
        <p className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground border border-border">
          Todavía no hay bares. Crea el primero con &quot;Nuevo bar&quot;.
        </p>
      )}

      {tenants && tenants.length > 0 && (
        <>
          {/* Desktop: table */}
          <div className="hidden overflow-hidden rounded-xl bg-card border border-border md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-secondary/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Nombre</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Slug</th>
                  <th className="px-4 py-2.5 font-medium">Plan</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                  <th className="px-4 py-2.5 text-right font-medium">Perfiles</th>
                  <th className="px-4 py-2.5 font-medium">Alta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tenants.map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-secondary/50">
                    <td className="px-4 py-3 font-medium">
                      <Link href={`/platform/tenants/${t.id}`} className="hover:underline">
                        {t.businessName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{t.email}</td>
                    <td className="px-4 py-3 font-mono text-xs">{t.slug}</td>
                    <td className="px-4 py-3">
                      <PlanBadge plan={t.plan} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={t.subscriptionStatus} />
                        <ExpiredBadge endsAt={t.subscriptionEndsAt} />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{t.profilesCount}</td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{formatDate(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <ul className="space-y-3 md:hidden">
            {tenants.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/platform/tenants/${t.id}`}
                  className="block space-y-2 rounded-xl bg-card p-4 border border-border"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{t.businessName}</span>
                    <PlanBadge plan={t.plan} />
                  </div>
                  <p className="break-all text-xs text-muted-foreground">{t.email}</p>
                  <p className="font-mono text-xs">{t.slug}</p>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={t.subscriptionStatus} />
                      <ExpiredBadge endsAt={t.subscriptionEndsAt} />
                    </span>
                    <span>
                      {t.profilesCount} {t.profilesCount === 1 ? 'perfil' : 'perfiles'} · {formatDate(t.createdAt)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
