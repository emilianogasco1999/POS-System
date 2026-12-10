'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createCashRegisterSchema, type CreateCashRegisterInput } from '@tano/shared';
import { CupSoda, Info, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { apiClient } from '@/core/api/api.client';
import { formatARS, usePosStore } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

interface CashRegisterItem {
  id: number;
  name: string;
  isActive: boolean;
  openShift: {
    id: number;
    openedAt: string;
    openedById: number;
    openingCash: string | number;
  } | null;
}

export default function CashRegistersPage() {
  const router = useRouter();
  const { setShift } = usePosStore();

  const [cashRegisters, setCashRegisters] = useState<CashRegisterItem[]>([]);
  const [maxCashRegisters, setMaxCashRegisters] = useState(6);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'idle'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [shiftRegister, setShiftRegister] = useState<CashRegisterItem | null>(null);
  const [openingCash, setOpeningCash] = useState('25000');
  const [openingLoading, setOpeningLoading] = useState(false);

  const form = useForm<z.input<typeof createCashRegisterSchema>, unknown, CreateCashRegisterInput>({
    resolver: zodResolver(createCashRegisterSchema),
    defaultValues: { name: '', isActive: true },
  });

  const loadCashRegisters = useCallback(async () => {
    try {
      const res = await apiClient.get<{
        data: CashRegisterItem[];
        meta: { maxCashRegisters: number; total: number };
      }>('/api/cash-registers');
      setCashRegisters(res.data.data);
      setMaxCashRegisters(res.data.meta.maxCashRegisters);
    } catch {
      toast.error('Error al cargar cajas');
    }
  }, []);

  useEffect(() => {
    loadCashRegisters();
  }, [loadCashRegisters]);

  const onCreateCashRegister = async (values: CreateCashRegisterInput) => {
    try {
      await apiClient.post('/api/cash-registers', values);
      toast.success(`Caja "${values.name}" creada`);
      form.reset({ name: '', isActive: true });
      setCreateOpen(false);
      await loadCashRegisters();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'No se pudo crear la caja';
      toast.error(msg);
    }
  };

  const handleSelectCashRegister = (cashRegister: CashRegisterItem) => {
    if (!cashRegister.isActive) {
      toast.error('Esta caja está inactiva');
      return;
    }
    if (cashRegister.openShift) {
      setShift({
        id: cashRegister.openShift.id,
        cashRegisterId: cashRegister.id,
        cashRegisterName: cashRegister.name,
        openingCash: Number(cashRegister.openShift.openingCash),
        openedAt: cashRegister.openShift.openedAt,
      });
      router.push('/pos');
      return;
    }
    setShiftRegister(cashRegister);
  };

  const handleOpenShift = async () => {
    if (!shiftRegister) return;
    setOpeningLoading(true);
    try {
      const cashNum = Number.parseFloat(openingCash) || 0;
      const res = await apiClient.post<{
        data: { id: number; cashRegisterId: number; openingCash: string | number; openedAt: string };
      }>('/api/cash-shifts/open', {
        cashRegisterId: shiftRegister.id,
        openingCash: cashNum,
      });
      setShift({
        id: res.data.data.id,
        cashRegisterId: shiftRegister.id,
        cashRegisterName: shiftRegister.name,
        openingCash: Number(res.data.data.openingCash),
        openedAt: res.data.data.openedAt,
      });
      toast.success(`Turno #${res.data.data.id} abierto en ${shiftRegister.name}`);
      setShiftRegister(null);
      router.push('/pos');
    } catch {
      toast.error('No se pudo abrir el turno de caja');
    } finally {
      setOpeningLoading(false);
    }
  };

  const filtered = cashRegisters.filter((cr) => {
    const matchesSearch = cr.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'open') return Boolean(cr.openShift);
    if (filter === 'idle') return !cr.openShift;
    return true;
  });

  const nameValue = form.watch('name') ?? '';

  return (
    <PosShell
      title="Cajas"
      rightSlot={
        <Button onClick={() => setCreateOpen(true)} className="h-9 rounded-xl gap-1.5">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Nueva Caja</span>
          <span className="sm:hidden">Nueva</span>
        </Button>
      }
    >
      <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
        {/* Header & Filters */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Seleccioná tu Caja</h2>
            <p className="text-sm text-muted-foreground">
              Abrí un turno de caja o ingresá a una caja activa para tomar pedidos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl bg-secondary p-1">
              {(
                [
                  ['all', `Todas (${cashRegisters.length})`],
                  ['open', 'Turno Abierto'],
                  ['idle', 'Disponibles'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                    filter === key
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar caja..."
                className="h-9 rounded-xl pl-9"
              />
            </div>
          </div>
        </div>

        {/* Cash Registers Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((cashRegister) => {
            const isOpen = Boolean(cashRegister.openShift);
            return (
              <div
                key={cashRegister.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CupSoda className="h-4 w-4 text-primary" />
                      <h3 className="text-sm font-bold">{cashRegister.name}</h3>
                    </div>
                    <Badge
                      variant="secondary"
                      className={cn(
                        'text-[10px]',
                        isOpen
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-accent text-accent-foreground',
                      )}
                    >
                      {isOpen ? `Turno #${cashRegister.openShift?.id}` : 'Caja'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isOpen
                      ? `Caja inicial: ${formatARS(Number(cashRegister.openShift?.openingCash ?? 0))}`
                      : cashRegister.isActive
                        ? 'Lista para abrir turno de caja'
                        : 'Deshabilitada'}
                  </p>
                </div>

                <Button
                  onClick={() => handleSelectCashRegister(cashRegister)}
                  disabled={!cashRegister.isActive}
                  variant={isOpen ? 'default' : 'secondary'}
                  className={cn(
                    'h-9 w-full rounded-lg font-semibold',
                    !isOpen && 'bg-primary text-primary-foreground hover:bg-primary/90',
                  )}
                >
                  {isOpen ? 'Entrar a Caja' : 'Abrir Turno'}
                </Button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal/Drawer: Nueva Caja */}
      <ResponsiveDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nueva Caja"
        description="Creá una caja física para operar turnos y ventas por separado."
      >
        <form onSubmit={form.handleSubmit(onCreateCashRegister)} className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-700">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              Límite de tu plan: {cashRegisters.length} de {maxCashRegisters} cajas creadas.
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="cash-register-name">Nombre *</Label>
              <span className="text-[11px] text-muted-foreground">{nameValue.length} / 80</span>
            </div>
            <Input
              id="cash-register-name"
              maxLength={80}
              placeholder="Ej: Caja Principal, Barra VIP, Terraza"
              {...form.register('name')}
            />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5">
            <div>
              <p className="text-sm font-semibold">Estado activo</p>
              <p className="text-xs text-muted-foreground">
                Habilitar para abrir turnos y registrar ventas.
              </p>
            </div>
            <Switch
              checked={form.watch('isActive')}
              onCheckedChange={(v) => form.setValue('isActive', Boolean(v))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              <Plus className="mr-1 h-4 w-4" />
              Crear Caja
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal/Drawer: Apertura de Caja (cash_shifts.opening_cash) */}
      <ResponsiveDialog
        open={Boolean(shiftRegister)}
        onOpenChange={(o) => !o && setShiftRegister(null)}
        title={`Abrir Turno — ${shiftRegister?.name ?? ''}`}
        description="Ingresá el efectivo inicial en caja para comenzar a vender."
        className="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="opening-cash">Efectivo inicial (ARS)</Label>
            <Input
              id="opening-cash"
              type="number"
              min={0}
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShiftRegister(null)}>
              Cancelar
            </Button>
            <Button onClick={handleOpenShift} disabled={openingLoading}>
              {openingLoading ? 'Abriendo...' : 'Abrir Caja e Ingresar'}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>
    </PosShell>
  );
}

