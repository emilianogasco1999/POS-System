"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { PinAuthorizationInput } from "@tano/shared"
import {
  Banknote,
  ArrowLeftRight,
  CreditCard,
  MoveRight,
  Plus,
  QrCode,
  Search,
  Split,
  Trash2,
  Wallet,
} from "lucide-react"
import { toast } from "sonner"
import { MpQrDialog } from "@/components/pos/mp-qr-dialog"
import { PinOverrideDialog } from "@/components/pos/pin-override-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { apiClient } from "@/core/api/api.client"
import {
  errorText,
  fetchMpEnabled,
  type ManualChargeMethod,
} from "@/core/api/payments"
import { formatARS, hasPermission, usePosStore } from "@/core/store/pos.store"
import { cn } from "@/lib/utils"
import { DeliverItemButton } from "./deliver-item-button"
import { MoveItemsDialog } from "./move-items-dialog"
import { PrepBadge } from "./prep-badge"
import { SplitBillDialog } from "./split-bill-dialog"
import {
  addItems,
  assignRegister,
  chargeTable,
  fetchTableOrder,
  minutesSince,
  openTable,
  voidTableOrder,
  type TableOrder,
} from "./tables-api"

interface ProductOption {
  id: number
  name: string
  price: string | number
  category: { id: number; name: string } | null
}

interface OpenShiftRegister {
  id: number
  name: string
}

const METHODS: Array<{
  id: ManualChargeMethod | "mp_qr"
  label: string
  icon: typeof Banknote
}> = [
  { id: "cash", label: "Efectivo", icon: Banknote },
  { id: "transfer", label: "Transferencia", icon: ArrowLeftRight },
  { id: "card", label: "Tarjeta", icon: CreditCard },
  { id: "qr", label: "Pago QR", icon: QrCode },
  { id: "mp_qr", label: "QR Mercado Pago", icon: Wallet },
]

interface TableOrderPanelProps {
  orderId: number | null
  /** A free table: no order exists until the first product is added. */
  newTable?: { id: number; name: string } | null
  /** Someone else occupied the free table first: the parent should show its order. */
  onTableTaken?: (tableId: number) => void
  onClose: () => void
  /** The order changed (items added or charged): the map should refresh. */
  onChanged: () => void
}

/** Detail of a table or named account: items with prep status, add products, charge. */
export function TableOrderPanel({
  orderId,
  newTable = null,
  onTableTaken,
  onClose,
  onChanged,
}: TableOrderPanelProps) {
  const profile = usePosStore((s) => s.profile)
  const canOpen = hasPermission(profile, "tables.open")
  const canCharge = hasPermission(profile, "tables.charge")
  const canMove = hasPermission(profile, "tables.move")
  const canSplit = hasPermission(profile, "tables.split")
  const canAdd = hasPermission(profile, "orders.create")

  const [order, setOrder] = useState<TableOrder | null>(null)
  // Starts as the selected order; becomes the new order's id once a free table gets its first product.
  const [activeId, setActiveId] = useState<number | null>(orderId)
  const [products, setProducts] = useState<ProductOption[]>([])
  const [search, setSearch] = useState("")
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const [chargeOpen, setChargeOpen] = useState(false)
  const [registers, setRegisters] = useState<OpenShiftRegister[]>([])
  const [registerId, setRegisterId] = useState<number | null>(null)
  const [method, setMethod] = useState<ManualChargeMethod | "mp_qr">("cash")
  const [cashReceived, setCashReceived] = useState("")
  const [mpEnabled, setMpEnabled] = useState(false)
  const [mpOpen, setMpOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)
  const [voidReason, setVoidReason] = useState("")
  const [pinOverrideOpen, setPinOverrideOpen] = useState(false)

  const load = useCallback(async () => {
    if (activeId === null) return
    try {
      setOrder(await fetchTableOrder(activeId))
    } catch (err) {
      toast.error(errorText(err, "No se pudo cargar la cuenta"))
    }
  }, [activeId])

  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  // The parent remounts the panel per order (key), so state starts fresh for each one.
  useEffect(() => {
    if (activeId === null) return
    void loadRef.current()
    // Prep status changes in the kitchen: keep the detail fresh while it is open.
    const timer = setInterval(() => void loadRef.current(), 10_000)
    return () => clearInterval(timer)
  }, [activeId])

  useEffect(() => {
    if (activeId === null && newTable === null) return
    apiClient
      .get<{ data: ProductOption[] }>("/api/products?available=true")
      .then((res) => setProducts(res.data.data))
      .catch(() => toast.error("No se pudo cargar el menú"))
    void fetchMpEnabled().then(setMpEnabled)
    // Loads once per panel: the parent remounts it per selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const categories = useMemo(() => {
    const map = new Map<number, string>()
    for (const p of products)
      if (p.category) map.set(p.category.id, p.category.name)
    return [...map.entries()].map(([id, name]) => ({ id, name }))
  }, [products])

  const visibleProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          (categoryId === null || p.category?.id === categoryId) &&
          p.name.toLowerCase().includes(search.trim().toLowerCase())
      ),
    [products, search, categoryId]
  )

  const isOpen = order?.status === "open"
  const isNew = order === null && activeId === null && newTable !== null
  const hasSplit = (order?.splits.length ?? 0) > 0
  const hasPaidParts = order?.splits.some((p) => p.status === "paid") ?? false
  const total = order ? Number(order.totalAmount) : 0
  const title = order
    ? (order.table?.name ??
      order.accountName ??
      `Cuenta #${order.ticketNumber}`)
    : (newTable?.name ?? "Cuenta")

  const handleAdd = async (product: ProductOption) => {
    if ((!order && !isNew) || busy) return
    setBusy(true)
    const line = {
      productId: product.id,
      quantity: 1,
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    try {
      if (order) {
        await addItems(order.id, [line])
        setNote("")
        await load()
      } else if (newTable) {
        // The table only becomes occupied now, with its first product.
        const opened = await openTable(newTable.id, [line])
        setNote("")
        setOrder(opened)
        setActiveId(opened.id)
      }
      onChanged()
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } })
        ?.response?.data?.code
      if (isNew && code === "TABLE_OCCUPIED" && newTable) {
        toast.error("Otro mozo ocupó la mesa. Se muestra su cuenta.")
        onTableTaken?.(newTable.id)
        return
      }
      toast.error(errorText(err, "No se pudo agregar el producto"))
    } finally {
      setBusy(false)
    }
  }

  const startCharge = async () => {
    try {
      const res = await apiClient.get<{
        data: Array<{ cashRegister: OpenShiftRegister }>
      }>("/api/cash-shifts/open")
      const open = res.data.data.map((s) => s.cashRegister)
      if (open.length === 0) {
        toast.error("Abrí un turno de caja para poder cobrar")
        return
      }
      setRegisters(open)
      setRegisterId(open[0]!.id)
      setMethod("cash")
      setCashReceived("")
      setChargeOpen(true)
    } catch (err) {
      toast.error(errorText(err, "No se pudieron cargar las cajas"))
    }
  }

  const finishCharged = async () => {
    toast.success("Cuenta cobrada")
    setChargeOpen(false)
    setMpOpen(false)
    onChanged()
    onClose()
  }

  const confirmCharge = async () => {
    if (!order || registerId === null) return
    setBusy(true)
    try {
      if (method === "mp_qr") {
        // The QR needs the order tied to a register's shift first.
        await assignRegister(order.id, registerId)
        setChargeOpen(false)
        setMpOpen(true)
        return
      }
      const received = Number.parseFloat(cashReceived)
      if (method === "cash" && !(received >= total)) {
        toast.error("El efectivo recibido no cubre el total")
        return
      }
      await chargeTable(order.id, {
        cashRegisterId: registerId,
        paymentMethod: method,
        ...(method === "cash" ? { cashReceived: received } : {}),
      })
      await finishCharged()
    } catch (err) {
      toast.error(errorText(err, "No se pudo cobrar la cuenta"))
      await load()
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  /** Voids the open account. Without the orders.void permission the API answers 403 and a supervisor PIN is asked. */
  const submitVoid = async (authorization?: PinAuthorizationInput) => {
    if (!order) return
    setBusy(true)
    try {
      await voidTableOrder(order.id, {
        ...(voidReason.trim() ? { reason: voidReason.trim() } : {}),
        ...(authorization ? { authorization } : {}),
      })
      toast.success(`${title} anulada`)
      setVoidOpen(false)
      onChanged()
      onClose()
    } catch (err: unknown) {
      const res = (
        err as {
          response?: {
            status?: number
            data?: { code?: string; error?: string }
          }
        }
      )?.response
      if (
        !authorization &&
        res?.status === 403 &&
        res?.data?.code === "PERMISSION_REQUIRED"
      ) {
        setPinOverrideOpen(true)
        return
      }
      if (authorization) throw err
      toast.error(res?.data?.error ?? "No se pudo anular la cuenta")
      await load()
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ResponsiveDialog
        open={(orderId !== null || newTable !== null) && !mpOpen}
        onOpenChange={(o) => !o && onClose()}
        title={title}
        description={
          order
            ? `Ticket #${order.ticketNumber} · abierta hace ${minutesSince(order.createdAt)} min${
                order.table?.area ? ` · ${order.table.area}` : ""
              }`
            : isNew
              ? "Mesa libre: se ocupa al agregar el primer producto"
              : undefined
        }
        className="sm:max-w-5xl"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <section className="space-y-3" aria-label="Consumos">
            <h3 className="text-sm font-medium text-muted-foreground">
              Consumos
            </h3>
            {(isNew || (order && order.items.length === 0)) && (
              <p className="text-sm text-muted-foreground">
                Todavía no hay consumos.
              </p>
            )}
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {order?.items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-border p-2.5 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">
                      {item.quantity} × {item.productNameSnapshot}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {formatARS(Number(item.subtotal))}
                    </span>
                  </div>
                  {item.note && (
                    <p className="mt-0.5 text-xs text-muted-foreground italic">
                      “{item.note}”
                    </p>
                  )}
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <PrepBadge status={item.prepStatus} />
                    {item.prepStatus === "ready" && (
                      <DeliverItemButton
                        itemId={item.id}
                        onDone={() => void load()}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="text-sm font-semibold">Total</span>
              <span className="text-xl font-semibold">{formatARS(total)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {isOpen &&
                canMove &&
                !hasSplit &&
                (order?.items.length ?? 0) > 0 && (
                  <Button
                    variant="outline"
                    onClick={() => setMoveOpen(true)}
                    disabled={busy}
                    className="gap-1.5"
                  >
                    <MoveRight className="h-4 w-4" aria-hidden /> Mover ítems
                  </Button>
                )}
              {isOpen && canSplit && (hasSplit || total > 0) && (
                <Button
                  variant="outline"
                  onClick={() => setSplitOpen(true)}
                  disabled={busy}
                  className="gap-1.5"
                >
                  <Split className="h-4 w-4" aria-hidden />{" "}
                  {hasSplit ? "Ver división" : "Dividir cuenta"}
                </Button>
              )}
              {isOpen && canCharge && !hasSplit && (
                <Button
                  onClick={startCharge}
                  disabled={busy || total <= 0}
                  className="flex-1"
                >
                  Cobrar {formatARS(total)}
                </Button>
              )}
              {isOpen && !hasPaidParts && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setVoidReason("")
                    setVoidOpen(true)
                  }}
                  disabled={busy}
                  className="gap-1.5 text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Anular cuenta
                </Button>
              )}
            </div>
          </section>

          {(isOpen || isNew) && canOpen && !canAdd && (
            <p className="text-sm text-muted-foreground">
              No tenés permiso para cargar productos.
            </p>
          )}
          {(isOpen || isNew) && canOpen && canAdd && !hasSplit && (
            <section className="space-y-3" aria-label="Agregar productos">
              <h3 className="text-sm font-medium text-muted-foreground">
                Agregar productos
              </h3>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto"
                  aria-label="Buscar producto"
                  className="pl-9"
                />
              </div>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nota para el próximo ítem (opcional)"
                aria-label="Nota para el próximo ítem"
                maxLength={255}
              />
              {categories.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    type="button"
                    variant={categoryId === null ? "default" : "outline"}
                    onClick={() => setCategoryId(null)}
                  >
                    Todos
                  </Button>
                  {categories.map((c) => (
                    <Button
                      key={c.id}
                      size="sm"
                      type="button"
                      variant={categoryId === c.id ? "default" : "outline"}
                      onClick={() => setCategoryId(c.id)}
                    >
                      {c.name}
                    </Button>
                  ))}
                </div>
              )}
              <ul className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {visibleProducts.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAdd(p)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl border border-border p-2.5 text-left text-sm transition-colors hover:bg-secondary disabled:opacity-60"
                      )}
                    >
                      <span className="font-medium">{p.name}</span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary-ink">
                        {formatARS(Number(p.price))}{" "}
                        <Plus className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </button>
                  </li>
                ))}
                {visibleProducts.length === 0 && (
                  <li className="text-sm text-muted-foreground">
                    No hay productos para mostrar.
                  </li>
                )}
              </ul>
            </section>
          )}
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={chargeOpen}
        onOpenChange={(o) => !o && setChargeOpen(false)}
        title={`Cobrar ${title}`}
        description={`Total ${formatARS(total)}`}
        className="sm:max-w-sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Caja (con turno abierto)</Label>
            {registers.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="table-charge-register"
                  checked={registerId === r.id}
                  onChange={() => setRegisterId(r.id)}
                />
                {r.name}
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.filter((m) => m.id !== "mp_qr" || mpEnabled).map((m) => (
              <Button
                key={m.id}
                type="button"
                variant={method === m.id ? "default" : "outline"}
                onClick={() => setMethod(m.id)}
                className="gap-1.5"
              >
                <m.icon className="h-4 w-4" aria-hidden /> {m.label}
              </Button>
            ))}
          </div>
          {method === "cash" && (
            <div className="space-y-1.5">
              <Label htmlFor="table-cash">Efectivo recibido (ARS)</Label>
              <Input
                id="table-cash"
                type="number"
                min={0}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setChargeOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={confirmCharge}
              disabled={busy || registerId === null}
            >
              {method === "mp_qr" ? "Mostrar QR" : "Confirmar cobro"}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={voidOpen}
        onOpenChange={(o) => !o && setVoidOpen(false)}
        title={`Anular ${title}`}
        description="La cuenta se cancela con todos sus consumos y la mesa queda libre. No se puede deshacer."
        className="sm:max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submitVoid()
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="table-void-reason">Motivo (opcional)</Label>
            <Input
              id="table-void-reason"
              maxLength={255}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Ej: Se retiraron sin pedir"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidOpen(false)}
            >
              Volver
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? "Anulando..." : "Confirmar anulación"}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      <PinOverrideDialog
        open={pinOverrideOpen}
        onOpenChange={setPinOverrideOpen}
        title="Autorizar anulación"
        description="Tu rol no permite anular cuentas. Un usuario autorizado debe ingresar su PIN."
        onAuthorize={submitVoid}
      />

      {order && (
        <MoveItemsDialog
          order={order}
          open={moveOpen}
          onClose={() => setMoveOpen(false)}
          onMoved={() => {
            void load()
            onChanged()
          }}
        />
      )}

      {order && (
        <SplitBillDialog
          order={order}
          open={splitOpen}
          canCharge={canCharge}
          onClose={() => setSplitOpen(false)}
          onOrderChange={(updated) => {
            setOrder(updated)
            onChanged()
            if (updated.status === "paid") {
              setSplitOpen(false)
              onClose()
            }
          }}
        />
      )}

      {mpOpen && order && (
        <MpQrDialog
          open
          orderId={order.id}
          amount={total}
          payment={null}
          onPaymentChange={() => undefined}
          onPaid={() => void finishCharged()}
          onClose={() => {
            setMpOpen(false)
            void load()
            onChanged()
          }}
        />
      )}
    </>
  )
}
