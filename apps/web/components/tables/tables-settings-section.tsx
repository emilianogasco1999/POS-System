'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';
import { errorText } from '@/core/api/payments';
import { hasPermission, usePosStore } from '@/core/store/pos.store';
import type { TableConfig } from './tables-api';

/** Settings > Mesas: create, rename, reorder and deactivate tables (Premium, settings.business). */
export function TablesSettingsSection() {
  const profile = usePosStore((s) => s.profile);
  const isPremium = usePosStore((s) => s.tenant?.plan === 'premium');
  const allowed = isPremium && hasPermission(profile, 'settings.business');

  const [tables, setTables] = useState<TableConfig[]>([]);
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editArea, setEditArea] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get<{ data: TableConfig[] }>('/api/tables/config');
      setTables(res.data.data);
    } catch {
      toast.error('No se pudieron cargar las mesas');
    }
  }, []);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    if (allowed) void loadRef.current();
  }, [allowed]);

  if (!allowed) return null;

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      toast.error(errorText(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void run(async () => {
      await apiClient.post('/api/tables/config', {
        name: name.trim(),
        area: area.trim() || null,
        sortOrder: tables.length === 0 ? 1 : Math.max(...tables.map((t) => t.sortOrder)) + 1,
      });
      setName('');
    }, 'No se pudo crear la mesa');
  };

  const saveEdit = (t: TableConfig) =>
    run(async () => {
      await apiClient.patch(`/api/tables/config/${t.id}`, { name: editName.trim(), area: editArea.trim() || null });
      setEditingId(null);
    }, 'No se pudo guardar la mesa');

  const toggleActive = (t: TableConfig) =>
    run(() => apiClient.patch(`/api/tables/config/${t.id}`, { isActive: !t.isActive }), 'No se pudo cambiar la mesa');

  /** Swaps a table with its neighbour, then renumbers (1..n) only the tables whose position changed. */
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (!tables[target]) return;
    const ordered = [...tables];
    [ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!];
    void run(async () => {
      for (const [i, t] of ordered.entries()) {
        if (t.sortOrder !== i + 1) await apiClient.patch(`/api/tables/config/${t.id}`, { sortOrder: i + 1 });
      }
    }, 'No se pudo reordenar');
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 lg:col-span-2">
      <div>
        <h2 className="text-base font-semibold">Mesas</h2>
        <p className="text-sm text-muted-foreground">Creá, renombrá, ordená y desactivá las mesas del salón.</p>
      </div>

      <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="table-name">Nombre</Label>
          <Input id="table-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Mesa 9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="table-area">Zona (opcional)</Label>
          <Input id="table-area" value={area} onChange={(e) => setArea(e.target.value)} maxLength={40} placeholder="Salón" />
        </div>
        <Button type="submit" disabled={busy || !name.trim()}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Agregar mesa
        </Button>
      </form>

      {tables.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no creaste mesas.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {tables.map((t, i) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              {editingId === t.id ? (
                <>
                  <Input
                    aria-label="Nombre de la mesa"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={40}
                    className="w-40"
                  />
                  <Input
                    aria-label="Zona de la mesa"
                    value={editArea}
                    onChange={(e) => setEditArea(e.target.value)}
                    maxLength={40}
                    className="w-40"
                    placeholder="Zona"
                  />
                  <Button size="sm" onClick={() => void saveEdit(t)} disabled={busy || !editName.trim()}>
                    <Check className="h-4 w-4" aria-label="Guardar" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                    <X className="h-4 w-4" aria-label="Cancelar" />
                  </Button>
                </>
              ) : (
                <>
                  <span className={t.isActive ? 'font-semibold' : 'font-semibold text-muted-foreground line-through'}>
                    {t.name}
                  </span>
                  <span className="text-muted-foreground">{t.area ?? 'Sin zona'}</span>
                  {!t.isActive && <span className="rounded-md bg-secondary px-2 py-0.5 text-xs">Inactiva</span>}
                  {t.status === 'occupied' && (
                    <span className="rounded-md bg-accent px-2 py-0.5 text-xs text-primary-ink">Ocupada</span>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                    <Button size="sm" variant="outline" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp className="h-4 w-4" aria-label="Subir" />
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy || i === tables.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown className="h-4 w-4" aria-label="Bajar" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingId(t.id);
                        setEditName(t.name);
                        setEditArea(t.area ?? '');
                      }}
                    >
                      <Pencil className="h-4 w-4" aria-label="Renombrar" />
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void toggleActive(t)}>
                      {t.isActive ? 'Desactivar' : 'Activar'}
                    </Button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
