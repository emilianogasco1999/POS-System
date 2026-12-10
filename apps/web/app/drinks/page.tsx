'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createDrinkSchema, type CreateDrinkInput } from '@tano/shared';
import { CupSoda, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { apiClient } from '@/core/api/api.client';
import { formatARS } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

interface DrinkItem {
  id: number;
  name: string;
  description: string | null;
  price: string | number;
  imageUrl: string | null;
  isAvailable: boolean;
}

export default function DrinksPage() {
  const [drinks, setDrinks] = useState<DrinkItem[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'avail' | 'paused'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const form = useForm<z.input<typeof createDrinkSchema>, unknown, CreateDrinkInput>({
    resolver: zodResolver(createDrinkSchema),
    defaultValues: { name: '', description: '', price: 0, isAvailable: true },
  });

  const loadDrinks = useCallback(async () => {
    try {
      const res = await apiClient.get<{ data: DrinkItem[] }>('/api/drinks');
      setDrinks(res.data.data);
    } catch {
      toast.error('No se pudo cargar el catálogo de bebidas');
    }
  }, []);

  useEffect(() => {
    loadDrinks();
  }, [loadDrinks]);

  const toggleAvailability = async (drink: DrinkItem) => {
    const next = !drink.isAvailable;
    setDrinks((prev) => prev.map((d) => (d.id === drink.id ? { ...d, isAvailable: next } : d)));
    try {
      await apiClient.patch(`/api/drinks/${drink.id}`, { isAvailable: next });
      toast.success(next ? `"${drink.name}" disponible` : `"${drink.name}" pausada`);
    } catch {
      toast.error('Error al actualizar disponibilidad');
      await loadDrinks();
    }
  };

  const onCreateDrink = async (values: CreateDrinkInput) => {
    try {
      await apiClient.post('/api/drinks', {
        ...values,
        description: values.description || null,
        imageUrl: values.imageUrl || null,
      });
      toast.success(`Bebida "${values.name}" creada`);
      form.reset({ name: '', description: '', price: 0, isAvailable: true });
      setCreateOpen(false);
      await loadDrinks();
    } catch {
      toast.error('No se pudo guardar la bebida');
    }
  };

  const filtered = drinks.filter((d) => {
    if (!d.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filter === 'avail') return d.isAvailable;
    if (filter === 'paused') return !d.isAvailable;
    return true;
  });

  return (
    <PosShell
      title="Catálogo de Bebidas"
      rightSlot={
        <Button onClick={() => setCreateOpen(true)} className="h-9 rounded-xl gap-1.5">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Nueva Bebida</span>
          <span className="sm:hidden">Nueva</span>
        </Button>
      }
    >
      <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Bebidas y Tragos</h2>
            <p className="text-sm text-muted-foreground">
              Administrá precios y pausá bebidas en tiempo real sin borrar historial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl bg-secondary p-1">
              {(
                [
                  ['all', `Todas (${drinks.length})`],
                  ['avail', 'Disponibles'],
                  ['paused', 'Pausadas'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                    filter === k
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar bebida..."
                className="h-9 rounded-xl pl-9"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((drink) => (
            <div
              key={drink.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                  <CupSoda className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3
                    className={cn(
                      'truncate text-sm font-semibold',
                      !drink.isAvailable && 'text-muted-foreground line-through',
                    )}
                  >
                    {drink.name}
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {drink.description ?? 'Sin descripción'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <span
                  className={cn(
                    'text-base font-bold',
                    drink.isAvailable ? 'text-primary' : 'text-muted-foreground',
                  )}
                >
                  {formatARS(Number(drink.price))}
                </span>

                <div className="flex items-center gap-2">
                  <Badge
                    variant="secondary"
                    className={cn(
                      'text-[10px]',
                      drink.isAvailable
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-secondary text-muted-foreground',
                    )}
                  >
                    {drink.isAvailable ? 'Disponible' : 'Pausada'}
                  </Badge>
                  <Switch
                    checked={drink.isAvailable}
                    onCheckedChange={() => toggleAvailability(drink)}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal/Drawer: Nueva Bebida */}
      <ResponsiveDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nueva Bebida"
        description="Agrega un trago o bebida al catálogo del POS."
      >
        <form onSubmit={form.handleSubmit(onCreateDrink)} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="drink-name">Nombre *</Label>
              <Input
                id="drink-name"
                placeholder="Ej: Fernet con Coca 500ml"
                {...form.register('name')}
              />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drink-price">Precio *</Label>
              <Input
                id="drink-price"
                type="number"
                min={0}
                step="0.01"
                {...form.register('price', { valueAsNumber: true })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="drink-desc">Descripción (opcional)</Label>
            <Textarea
              id="drink-desc"
              rows={2}
              placeholder="Detalle de ingredientes o tamaño..."
              {...form.register('description')}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5">
            <div>
              <p className="text-sm font-semibold">Disponible para venta</p>
              <p className="text-xs text-muted-foreground">
                Visible inmediatamente en la caja.
              </p>
            </div>
            <Switch
              checked={form.watch('isAvailable')}
              onCheckedChange={(v) => form.setValue('isAvailable', Boolean(v))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              <Plus className="mr-1 h-4 w-4" />
              Guardar Bebida
            </Button>
          </div>
        </form>
      </ResponsiveDialog>
    </PosShell>
  );
}
