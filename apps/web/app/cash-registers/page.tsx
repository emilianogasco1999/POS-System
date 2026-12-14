"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import {
  createCashRegisterSchema,
  type CashMovementType,
  type CreateCashRegisterInput,
  type PinAuthorizationInput,
} from "@tano/shared"
import {
  ArrowDownUp,
  CupSoda,
  Info,
  Lock,
  Pencil,
  Plus,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { PosShell } from "@/components/layout/pos-shell"
import { PinOverrideDialog } from "@/components/pos/pin-override-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DialogCancelButton,
  ResponsiveDialog,
} from "@/components/ui/responsive-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { SalesByMethodGrid } from "@/components/cash-shifts/sales-by-method"
import { apiClient } from "@/core/api/api.client"
import { formatARS, hasPermission, usePosStore } from "@/core/store/pos.store"
import { cn } from "@/lib/utils"
import { formatClock, minutesUntil, nextOccurrenceIso } from "@/lib/shift-time"

interface CashRegisterItem {
  id: number
  name: string
  isActive: boolean
  openShift: {
    id: number
    openedAt: string
    openedById: number
    openingCash: string | number
    plannedEndAt: string | null
  } | null
}

interface ShiftSummary {
  id: number
  openingCash: number
  blindCount: boolean
  cashSales: number | null
  movementsIn: number | null
  movementsOut: number | null
  expectedCash: number | null
  ordersCount?: number
  salesByMethod?: Record<string, number>
  plannedEndAt?: string | null
}

interface ClosedShiftResult {
  id: number
  expectedCash: string | number
  declaredCash: string | number
  cashDifference: string | number
}

export default function CashRegistersPage() {
  const router = useRouter()
  const { shift, setShift, profile } = usePosStore()
  const canManageRegisters = hasPermission(profile, "settings.cash_registers")

  const [cashRegisters, setCashRegisters] = useState<CashRegisterItem[]>([])
  const [maxCashRegisters, setMaxCashRegisters] = useState(6)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<"all" | "open" | "idle">("all")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CashRegisterItem | null>(null)
  const [shiftRegister, setShiftRegister] = useState<CashRegisterItem | null>(
    null
  )
  const [openingCash, setOpeningCash] = useState("25000")
  const [plannedEndTime, setPlannedEndTime] = useState("")
  const [openingLoading, setOpeningLoading] = useState(false)

  const [movementTarget, setMovementTarget] = useState<CashRegisterItem | null>(
    null
  )
  const [movementType, setMovementType] = useState<CashMovementType>("out")
  const [movementAmount, setMovementAmount] = useState("")
  const [movementReason, setMovementReason] = useState("")
  const [movementLoading, setMovementLoading] = useState(false)

  const [closeTarget, setCloseTarget] = useState<CashRegisterItem | null>(null)
  const [closeSummary, setCloseSummary] = useState<ShiftSummary | null>(null)
  const [declaredCash, setDeclaredCash] = useState("")
  const [closeNotes, setCloseNotes] = useState("")
  const [closeLoading, setCloseLoading] = useState(false)
  const [closedResult, setClosedResult] = useState<ClosedShiftResult | null>(
    null
  )

  const [pinAction, setPinAction] = useState<"movement" | "close" | null>(null)

  const form = useForm<
    z.input<typeof createCashRegisterSchema>,
    unknown,
    CreateCashRegisterInput
  >({
    resolver: zodResolver(createCashRegisterSchema),
    defaultValues: { name: "", isActive: true },
  })

  const loadCashRegisters = useCallback(async () => {
    try {
      const res = await apiClient.get<{
        data: CashRegisterItem[]
        meta: { maxCashRegisters: number; total: number }
      }>("/api/cash-registers")
      setCashRegisters(res.data.data)
      setMaxCashRegisters(res.data.meta.maxCashRegisters)
    } catch {
      toast.error("Error al cargar cajas")
    }
  }, [])

  useEffect(() => {
    loadCashRegisters()
  }, [loadCashRegisters])

  const openCreate = () => {
    setEditing(null)
    form.reset({ name: "", isActive: true })
    setFormOpen(true)
  }

  const openEdit = (cashRegister: CashRegisterItem) => {
    setEditing(cashRegister)
    form.reset({ name: cashRegister.name, isActive: cashRegister.isActive })
    setFormOpen(true)
  }

  const onSubmitCashRegister = async (values: CreateCashRegisterInput) => {
    try {
      if (editing) {
        await apiClient.patch(`/api/cash-registers/${editing.id}`, values)
        toast.success(`Caja "${values.name}" actualizada`)
      } else {
        await apiClient.post("/api/cash-registers", values)
        toast.success(`Caja "${values.name}" creada`)
      }
      setFormOpen(false)
      await loadCashRegisters()
    } catch (err: unknown) {
      const data = (
        err as { response?: { data?: { error?: string; code?: string } } }
      )?.response?.data
      if (data?.code === "CASH_REGISTER_HAS_OPEN_SHIFT") {
        toast.error("Cerrá el turno abierto antes de desactivar la caja")
        return
      }
      toast.error(
        data?.error ??
          (editing
            ? "No se pudo actualizar la caja"
            : "No se pudo crear la caja")
      )
    }
  }

  const handleSelectCashRegister = (cashRegister: CashRegisterItem) => {
    if (!cashRegister.isActive) {
      toast.error("Esta caja está inactiva")
      return
    }
    if (cashRegister.openShift) {
      setShift({
        id: cashRegister.openShift.id,
        cashRegisterId: cashRegister.id,
        cashRegisterName: cashRegister.name,
        openingCash: Number(cashRegister.openShift.openingCash),
        openedAt: cashRegister.openShift.openedAt,
        plannedEndAt: cashRegister.openShift.plannedEndAt,
      })
      router.push("/pos")
      return
    }
    setShiftRegister(cashRegister)
  }

  const handleOpenShift = async () => {
    if (!shiftRegister) return
    setOpeningLoading(true)
    try {
      const cashNum = Number.parseFloat(openingCash) || 0
      const res = await apiClient.post<{
        data: {
          id: number
          cashRegisterId: number
          openingCash: string | number
          openedAt: string
          plannedEndAt: string | null
        }
      }>("/api/cash-shifts/open", {
        cashRegisterId: shiftRegister.id,
        openingCash: cashNum,
        plannedEndAt: nextOccurrenceIso(plannedEndTime),
      })
      setShift({
        id: res.data.data.id,
        cashRegisterId: shiftRegister.id,
        cashRegisterName: shiftRegister.name,
        openingCash: Number(res.data.data.openingCash),
        openedAt: res.data.data.openedAt,
        plannedEndAt: res.data.data.plannedEndAt,
      })
      toast.success(
        `Turno #${res.data.data.id} abierto en ${shiftRegister.name}`
      )
      setShiftRegister(null)
      router.push("/pos")
    } catch {
      toast.error("No se pudo abrir el turno de caja")
    } finally {
      setOpeningLoading(false)
    }
  }

  const submitMovement = async (authorization?: PinAuthorizationInput) => {
    if (!movementTarget?.openShift) return
    const amountNum = Number.parseFloat(movementAmount)
    if (
      !Number.isFinite(amountNum) ||
      amountNum <= 0 ||
      !movementReason.trim()
    ) {
      toast.error("Ingresá un monto mayor a 0 y un motivo")
      return
    }
    setMovementLoading(true)
    try {
      await apiClient.post(
        `/api/cash-shifts/${movementTarget.openShift.id}/movements`,
        {
          type: movementType,
          amount: amountNum,
          reason: movementReason.trim(),
          ...(authorization ? { authorization } : {}),
        }
      )
      toast.success(
        `${movementType === "in" ? "Ingreso" : "Egreso"} de ${formatARS(amountNum)} registrado`
      )
      setMovementTarget(null)
      setMovementAmount("")
      setMovementReason("")
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            status?: number
            data?: { code?: string; error?: string }
          }
        }
      )?.response
      if (
        !authorization &&
        resp?.status === 403 &&
        resp?.data?.code === "PERMISSION_REQUIRED"
      ) {
        setPinAction("movement")
        return
      }
      if (authorization) throw err
      toast.error(resp?.data?.error ?? "No se pudo registrar el movimiento")
    } finally {
      setMovementLoading(false)
    }
  }

  const openCloseModal = async (cashRegister: CashRegisterItem) => {
    if (!cashRegister.openShift) return
    setCloseTarget(cashRegister)
    setClosedResult(null)
    setDeclaredCash("")
    setCloseNotes("")
    setCloseSummary(null)
    try {
      const res = await apiClient.get<{ data: ShiftSummary }>(
        `/api/cash-shifts/${cashRegister.openShift.id}/summary`
      )
      setCloseSummary(res.data.data)
    } catch {
      toast.error("No se pudo obtener el resumen del turno")
      setCloseTarget(null)
    }
  }

  const submitCloseShift = async (authorization?: PinAuthorizationInput) => {
    if (!closeTarget?.openShift) return
    const declaredNum = Number.parseFloat(declaredCash)
    if (!Number.isFinite(declaredNum) || declaredNum < 0) {
      toast.error("Ingresá el efectivo contado")
      return
    }
    setCloseLoading(true)
    try {
      const res = await apiClient.post<{ data: ClosedShiftResult }>(
        `/api/cash-shifts/${closeTarget.openShift.id}/close`,
        {
          declaredCash: declaredNum,
          ...(closeNotes.trim() ? { notes: closeNotes.trim() } : {}),
          ...(authorization ? { authorization } : {}),
        }
      )
      setClosedResult(res.data.data)
      if (shift?.id === closeTarget.openShift.id) {
        setShift(null)
      }
      toast.success(`Turno #${closeTarget.openShift.id} cerrado`)
      await loadCashRegisters()
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            status?: number
            data?: { code?: string; error?: string }
          }
        }
      )?.response
      if (
        !authorization &&
        resp?.status === 403 &&
        resp?.data?.code === "PERMISSION_REQUIRED"
      ) {
        setPinAction("close")
        return
      }
      if (authorization) throw err
      toast.error(resp?.data?.error ?? "No se pudo cerrar el turno")
    } finally {
      setCloseLoading(false)
    }
  }

  const filtered = cashRegisters.filter((cr) => {
    const matchesSearch = cr.name.toLowerCase().includes(search.toLowerCase())
    if (!matchesSearch) return false
    if (filter === "open") return Boolean(cr.openShift)
    if (filter === "idle") return !cr.openShift
    return true
  })

  const nameValue = form.watch("name") ?? ""

  return (
    <PosShell
      title="Cajas"
      rightSlot={
        canManageRegisters && (
          <Button onClick={openCreate} className="h-9 gap-1.5 rounded-xl">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Nueva Caja</span>
            <span className="sm:hidden">Nueva</span>
          </Button>
        )
      }
    >
      <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
        {/* Header & Filters */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">
              Seleccioná tu Caja
            </h2>
            <p className="text-sm text-muted-foreground">
              Abrí un turno de caja o ingresá a una caja activa para tomar
              pedidos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl bg-secondary p-1">
              {(
                [
                  ["all", `Todas (${cashRegisters.length})`],
                  ["open", "Turno Abierto"],
                  ["idle", "Disponibles"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    filter === key
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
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
            const isOpen = Boolean(cashRegister.openShift)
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
                    <div className="flex items-center gap-1">
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-[10px]",
                          isOpen
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-accent text-accent-foreground"
                        )}
                      >
                        {isOpen
                          ? `Turno #${cashRegister.openShift?.id}`
                          : "Caja"}
                      </Badge>
                      {canManageRegisters && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Editar ${cashRegister.name}`}
                          onClick={() => openEdit(cashRegister)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isOpen
                      ? `Caja inicial: ${formatARS(Number(cashRegister.openShift?.openingCash ?? 0))}`
                      : cashRegister.isActive
                        ? "Lista para abrir turno de caja"
                        : "Deshabilitada"}
                  </p>
                  {isOpen && cashRegister.openShift?.plannedEndAt && (
                    <p
                      className={cn(
                        "text-xs",
                        minutesUntil(cashRegister.openShift.plannedEndAt) <= 0
                          ? "font-semibold text-red-600"
                          : "text-muted-foreground"
                      )}
                    >
                      {minutesUntil(cashRegister.openShift.plannedEndAt) <= 0
                        ? `Jornada vencida (terminaba a las ${formatClock(cashRegister.openShift.plannedEndAt)})`
                        : `Termina a las ${formatClock(cashRegister.openShift.plannedEndAt)}`}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Button
                    onClick={() => handleSelectCashRegister(cashRegister)}
                    disabled={!cashRegister.isActive}
                    variant={isOpen ? "default" : "secondary"}
                    className={cn(
                      "h-9 w-full rounded-lg font-semibold",
                      !isOpen &&
                        "bg-primary text-primary-foreground hover:bg-primary/90"
                    )}
                  >
                    {isOpen ? "Entrar a Caja" : "Abrir Turno"}
                  </Button>
                  {isOpen && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setMovementType("out")
                          setMovementAmount("")
                          setMovementReason("")
                          setMovementTarget(cashRegister)
                        }}
                        className="h-8 rounded-lg text-xs"
                      >
                        <ArrowDownUp className="mr-1 h-3.5 w-3.5" />
                        Movimiento
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void openCloseModal(cashRegister)}
                        className="h-8 rounded-lg text-xs"
                      >
                        <Lock className="mr-1 h-3.5 w-3.5" />
                        Cerrar
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Modal/Drawer: Nueva / Editar Caja */}
      <ResponsiveDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? "Editar Caja" : "Nueva Caja"}
        description={
          editing
            ? "Cambiá el nombre o desactivá la caja. El historial de turnos se conserva."
            : "Creá una caja física para operar turnos y ventas por separado."
        }
        confirmClose={form.formState.isDirty}
      >
        <form
          onSubmit={form.handleSubmit(onSubmitCashRegister)}
          className="space-y-4"
        >
          {!editing && (
            <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-700">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                Límite de tu plan: {cashRegisters.length} de {maxCashRegisters}{" "}
                cajas creadas.
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="cash-register-name">Nombre *</Label>
              <span className="text-[11px] text-muted-foreground">
                {nameValue.length} / 80
              </span>
            </div>
            <Input
              id="cash-register-name"
              maxLength={80}
              placeholder="Ej: Caja Principal, Barra VIP, Terraza"
              {...form.register("name")}
            />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">
                {form.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5">
            <div>
              <p className="text-sm font-semibold">Estado activo</p>
              <p className="text-xs text-muted-foreground">
                {editing?.openShift
                  ? "Cerrá el turno abierto para poder desactivarla."
                  : "Habilitar para abrir turnos y registrar ventas."}
              </p>
            </div>
            <Switch
              disabled={Boolean(editing?.openShift)}
              checked={form.watch("isActive")}
              onCheckedChange={(v) => form.setValue("isActive", Boolean(v))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <DialogCancelButton />
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {editing ? "Guardar Cambios" : "Crear Caja"}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal/Drawer: Apertura de Caja (cash_shifts.opening_cash) */}
      <ResponsiveDialog
        open={Boolean(shiftRegister)}
        onOpenChange={(o) => !o && setShiftRegister(null)}
        title={`Abrir Turno — ${shiftRegister?.name ?? ""}`}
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
          <div className="space-y-1.5">
            <Label htmlFor="planned-end">Mi jornada termina a las (opcional)</Label>
            <Input
              id="planned-end"
              type="time"
              value={plannedEndTime}
              onChange={(e) => setPlannedEndTime(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Es solo un recordatorio: no cierra la caja. Te avisamos 15 minutos antes.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShiftRegister(null)}
            >
              Cancelar
            </Button>
            <Button onClick={handleOpenShift} disabled={openingLoading}>
              {openingLoading ? "Abriendo..." : "Abrir Caja e Ingresar"}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      {/* Modal: Ingreso / Egreso de Caja */}
      <ResponsiveDialog
        open={Boolean(movementTarget)}
        onOpenChange={(o) => !o && setMovementTarget(null)}
        title={`Movimiento de Caja — ${movementTarget?.name ?? ""}`}
        description="Registrá un ingreso o egreso de efectivo con su motivo."
        className="sm:max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submitMovement()
          }}
          className="space-y-4"
        >
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Tipo *</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["in", "Ingreso (+)"],
                  ["out", "Egreso (−)"],
                ] as const
              ).map(([t, lbl]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMovementType(t)}
                  className={cn(
                    "h-10 rounded-xl border text-xs font-semibold transition-colors",
                    movementType === t
                      ? "border-primary bg-accent text-primary"
                      : "border-border bg-background text-muted-foreground"
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="movement-amount">Monto (ARS) *</Label>
            <Input
              id="movement-amount"
              name="amount"
              type="number"
              min={1}
              step="0.01"
              required
              value={movementAmount}
              onChange={(e) => setMovementAmount(e.target.value)}
              placeholder="5000"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="movement-reason">Motivo *</Label>
            <Input
              id="movement-reason"
              name="reason"
              required
              maxLength={255}
              value={movementReason}
              onChange={(e) => setMovementReason(e.target.value)}
              placeholder="Ej: Pago a proveedor de hielo"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMovementTarget(null)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={movementLoading}>
              {movementLoading ? "Guardando..." : "Registrar"}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal: Cierre de Caja (Arqueo ciego / completo) */}
      <ResponsiveDialog
        open={Boolean(closeTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setCloseTarget(null)
            setClosedResult(null)
          }
        }}
        title={`Cerrar Caja — ${closeTarget?.name ?? ""}`}
        description={
          closedResult
            ? "Turno cerrado. Este es el resultado del arqueo."
            : closeSummary?.blindCount
              ? "Arqueo ciego: revisá lo cobrado por transferencia y QR, contá el efectivo físico e ingresá el monto declarado."
              : "Revisá el resumen del turno y declará el efectivo contado."
        }
        className="sm:max-w-md"
      >
        {closedResult ? (
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Esperado:</span>
                <span className="font-semibold">
                  {formatARS(Number(closedResult.expectedCash))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Declarado:</span>
                <span className="font-semibold">
                  {formatARS(Number(closedResult.declaredCash))}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-bold">
                <span>Diferencia:</span>
                <span
                  className={cn(
                    Number(closedResult.cashDifference) === 0
                      ? "text-emerald-600"
                      : "text-destructive"
                  )}
                >
                  {formatARS(Number(closedResult.cashDifference))}
                </span>
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => {
                  setCloseTarget(null)
                  setClosedResult(null)
                }}
              >
                Listo
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submitCloseShift()
            }}
            className="space-y-4"
          >
            {closeSummary && !closeSummary.blindCount && (
              <div className="space-y-1.5 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Caja inicial</span>
                  <span>{formatARS(closeSummary.openingCash)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ventas efectivo</span>
                  <span>{formatARS(closeSummary.cashSales ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Ingresos / Egresos
                  </span>
                  <span>
                    +{formatARS(closeSummary.movementsIn ?? 0)} / −
                    {formatARS(closeSummary.movementsOut ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5 text-sm font-bold">
                  <span>Efectivo esperado</span>
                  <span>{formatARS(closeSummary.expectedCash ?? 0)}</span>
                </div>
              </div>
            )}

            {closeSummary && closeSummary.salesByMethod && (
              <div className="space-y-2">
                <p className="text-xs font-semibold">
                  {closeSummary.blindCount
                    ? "Cobrado en el turno por medios digitales"
                    : `Ventas del turno por medio de pago (${closeSummary.ordersCount ?? 0} ${
                        closeSummary.ordersCount === 1 ? "venta" : "ventas"
                      })`}
                </p>
                <SalesByMethodGrid
                  salesByMethod={closeSummary.salesByMethod}
                  hideCash={closeSummary.blindCount}
                />
                <p className="text-[11px] text-muted-foreground">
                  {closeSummary.blindCount
                    ? "El efectivo se cuenta a ciegas: ingresá lo que hay en la caja."
                    : "Solo el efectivo entra en el efectivo esperado; el resto es informativo."}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="declared-cash">Efectivo contado (ARS) *</Label>
              <Input
                id="declared-cash"
                name="declaredCash"
                type="number"
                min={0}
                step="0.01"
                required
                value={declaredCash}
                onChange={(e) => setDeclaredCash(e.target.value)}
                placeholder="0"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="close-notes">Notas (opcional)</Label>
              <Input
                id="close-notes"
                name="notes"
                maxLength={500}
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Observaciones del cierre"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCloseTarget(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={closeLoading || !closeSummary}>
                {closeLoading ? "Cerrando..." : "Confirmar Cierre"}
              </Button>
            </div>
          </form>
        )}
      </ResponsiveDialog>

      <PinOverrideDialog
        open={pinAction !== null}
        onOpenChange={(o) => !o && setPinAction(null)}
        title="Autorizar operación de caja"
        onAuthorize={(auth) =>
          pinAction === "movement"
            ? submitMovement(auth)
            : submitCloseShift(auth)
        }
      />
    </PosShell>
  )
}
