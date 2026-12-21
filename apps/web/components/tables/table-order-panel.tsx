"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { PinAuthorizationInput } from "@tano/shared"
import {
  Banknote,
  ArrowLeftRight,
  CreditCard,
  Minus,
  MoveRight,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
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
  isNotFound,
  fetchMpEnabled,
  type ManualChargeMethod,
} from "@/core/api/payments"
import { formatARS, hasPermission, usePosStore } from "@/core/store/pos.store"
import { cn } from "@/lib/utils"
import { ComandaItemActions } from "./deliver-item-button"
import { refreshWaiterAlerts } from "@/core/store/waiter-alerts.store"
import { MoveItemsDialog } from "./move-items-dialog"
import { PrepBadge, PrepOperatorNote } from "./prep-badge"
import { useRealtimeRefresh } from "@/core/realtime/realtime-bus"
import { SplitBillDialog } from "./split-bill-dialog"
import {
  PaperWidthToggle,
  ReceiptDialog,
  ReceiptPrinter,
} from "./receipt-print"
import { accountReceipt, partReceipt, type ReceiptJob } from "./table-receipts"
import { usePaperWidth } from "@/core/print/paper-width"
import {
  addItems,
  assignRegister,
  chargeTable,
  fetchTableOrder,
  minutesSince,
  openTable,
  recordPreAccountPrint,
  removeDraftItem,
  sendOrder,
  updateDraftQuantity,
  voidTableOrder,
  type TableOrder,
  type TableOrderItem,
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
  // Ticket being sent to the printer, and the ticket offered right after a charge.
  const [printJob, setPrintJob] = useState<ReceiptJob | null>(null)
  const [receiptJob, setReceiptJob] = useState<ReceiptJob | null>(null)
  // The panel closes when the post-charge ticket is dismissed, not before: the cashier may want to print it.
  const closeAfterReceipt = useRef(false)
  const paperWidthMm = usePaperWidth((s) => s.paperWidthMm)
  const [voidReason, setVoidReason] = useState("")
  const [pinOverrideOpen, setPinOverrideOpen] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)

  const load = useCallback(async () => {
    if (activeId === null) return
    try {
      setOrder(await fetchTableOrder(activeId))
    } catch (err) {
      // The order no longer exists (every item was moved out, or it was voided elsewhere): this is not an
      // error, just close the panel and refresh the map. Realtime hints can arrive right after our own write.
      if (isNotFound(err)) {
        onChanged()
        onClose()
        return
      }
      toast.error(errorText(err, "No se pudo cargar la cuenta"))
    }
  }, [activeId, onChanged, onClose])

  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useRealtimeRefresh(["tables-changed", "items-ready", "kds-changed"], () => {
    if (activeId !== null) void loadRef.current()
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
  // Items the waiter took but did not confirm yet: they do not reach the kitchen/bar until then.
  const drafts = order?.items.filter((i) => i.prepStatus === "draft") ?? []
  const draftUnits = drafts.reduce((sum, i) => sum + i.quantity, 0)
  const hasDrafts = drafts.length > 0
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

  /** Closing with unsent items asks first: they stay saved on the table but nobody is preparing them. */
  const requestClose = () => {
    if (hasDrafts && !busy) setLeaveOpen(true)
    else onClose()
  }

  const handleSend = async (thenClose = false) => {
    if (!order || busy) return
    setBusy(true)
    try {
      setOrder(await sendOrder(order.id))
      toast.success("Pedido enviado a cocina y barra")
      onChanged()
      if (thenClose) {
        setLeaveOpen(false)
        onClose()
      }
    } catch (err) {
      toast.error(errorText(err, "No se pudo enviar el pedido"))
      await load()
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveDraft = async (item: TableOrderItem) => {
    if (!order || busy) return
    setBusy(true)
    try {
      const updated = await removeDraftItem(order.id, item.id)
      onChanged()
      if (updated === null) {
        // The last item left: the empty order is gone and the table is free again.
        toast.success(`${title} liberada`)
        onClose()
        return
      }
      setOrder(updated)
    } catch (err) {
      toast.error(errorText(err, "No se pudo quitar el ítem"))
      await load()
    } finally {
      setBusy(false)
    }
  }

  const handleDraftQuantity = async (item: TableOrderItem, delta: number) => {
    if (!order || busy) return
    const quantity = item.quantity + delta
    if (quantity < 1) return void handleRemoveDraft(item)
    setBusy(true)
    try {
      setOrder(await updateDraftQuantity(order.id, item.id, quantity))
      onChanged()
    } catch (err) {
      toast.error(errorText(err, "No se pudo cambiar la cantidad"))
      await load()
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

  const finishCharged = async (
    paidWith: ManualChargeMethod | "mp_qr",
    received?: number
  ) => {
    toast.success("Cuenta cobrada")
    setChargeOpen(false)
    setMpOpen(false)
    onChanged()
    if (order) {
      closeAfterReceipt.current = true
      setReceiptJob(
        accountReceipt(order, {
          kind: "receipt",
          method: paidWith,
          cashReceived: received,
          cashierName: profile?.name,
        })
      )
      return
    }
    onClose()
  }

  /** Logs the print (audit) and only then sends the pre-account to the printer. */
  const printPreAccount = async (partNumber?: number) => {
    if (!order || busy) return
    const job =
      partNumber === undefined
        ? accountReceipt(order, {
            kind: "pre_account",
            cashierName: profile?.name,
          })
        : partReceipt(order, partNumber, {
            kind: "pre_account",
            cashierName: profile?.name,
          })
    if (!job) return
    setBusy(true)
    try {
      await recordPreAccountPrint(order.id, {
        paperWidthMm,
        ...(partNumber !== undefined ? { partNumber } : {}),
      })
      setPrintJob(job)
    } catch (err) {
      toast.error(errorText(err, "No se pudo registrar la impresión"))
    } finally {
      setBusy(false)
    }
  }

  const dismissReceipt = () => {
    setReceiptJob(null)
    if (closeAfterReceipt.current) {
      closeAfterReceipt.current = false
      onClose()
    }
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
      await finishCharged(method, method === "cash" ? received : undefined)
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
        onOpenChange={(o) => !o && requestClose()}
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
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-2">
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
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <PrepBadge status={item.prepStatus} />
                      <PrepOperatorNote
                        pickedUpBy={item.pickedUpBy}
                        deliveredBy={item.deliveredBy}
                      />
                    </div>
                    {item.prepStatus === "draft" && canAdd && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleDraftQuantity(item, -1)}
                          aria-label={`Quitar una unidad de ${item.productNameSnapshot}`}
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleDraftQuantity(item, 1)}
                          aria-label={`Agregar una unidad de ${item.productNameSnapshot}`}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleRemoveDraft(item)}
                          aria-label={`Quitar ${item.productNameSnapshot}`}
                          className="text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      </div>
                    )}
                    {(item.prepStatus === "ready" ||
                      item.prepStatus === "picked_up") && (
                      <ComandaItemActions
                        itemId={item.id}
                        status={item.prepStatus}
                        onDone={() => {
                          void load()
                          void refreshWaiterAlerts()
                          onChanged()
                        }}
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
            {hasDrafts && canAdd && (
              <Button
                onClick={() => void handleSend()}
                disabled={busy}
                className="w-full gap-1.5"
              >
                <Send className="h-4 w-4" aria-hidden /> Confirmar pedido (
                {draftUnits} {draftUnits === 1 ? "ítem" : "ítems"})
              </Button>
            )}
            {hasDrafts && (
              <p className="text-xs text-muted-foreground">
                Los ítems sin enviar no llegan a la cocina ni a la barra hasta
                que confirmes el pedido. No se puede cobrar con ítems sin
                enviar.
              </p>
            )}
            {isOpen && !hasSplit && total > 0 && !hasDrafts && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  onClick={() => void printPreAccount()}
                  disabled={busy}
                  className="gap-1.5"
                >
                  <Printer className="h-4 w-4" aria-hidden /> Imprimir cuenta
                </Button>
                <PaperWidthToggle />
              </div>
            )}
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
                  disabled={busy || total <= 0 || hasDrafts}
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
              <ul className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-2 sm:grid-cols-2">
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
        open={leaveOpen}
        onOpenChange={(o) => !o && setLeaveOpen(false)}
        title="Hay ítems sin enviar"
        description={`${draftUnits} ${draftUnits === 1 ? "ítem todavía no llegó" : "ítems todavía no llegaron"} a la cocina ni a la barra. Quedan guardados en la mesa.`}
        className="sm:max-w-sm"
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setLeaveOpen(false)}>
            Seguir editando
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setLeaveOpen(false)
              onClose()
            }}
          >
            Salir sin enviar
          </Button>
          {canAdd && (
            <Button onClick={() => void handleSend(true)} disabled={busy}>
              Confirmar y salir
            </Button>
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
          onMoved={({ sourceGone }) => {
            onChanged()
            // Everything moved out: this order no longer exists and its table is free.
            if (sourceGone) onClose()
            else void load()
          }}
        />
      )}

      {order && (
        <SplitBillDialog
          order={order}
          open={splitOpen}
          canCharge={canCharge}
          onClose={() => setSplitOpen(false)}
          onPrintPart={(partNumber) => void printPreAccount(partNumber)}
          onPartCharged={({
            partNumber,
            method: paidWith,
            cashReceived: received,
            updated,
          }) => {
            // The ticket is built from the order as it was before the charge flipped the part to paid.
            const job = partReceipt(order, partNumber, {
              kind: "receipt",
              method: paidWith,
              cashReceived: received,
              cashierName: profile?.name,
            })
            if (job) {
              closeAfterReceipt.current = updated.status === "paid"
              setReceiptJob(job)
            }
          }}
          onOrderChange={(updated) => {
            setOrder(updated)
            onChanged()
            if (updated.status === "paid") {
              setSplitOpen(false)
              if (!receiptJob && !closeAfterReceipt.current) onClose()
            }
          }}
        />
      )}

      <ReceiptPrinter job={printJob} onDone={() => setPrintJob(null)} />
      <ReceiptDialog
        job={receiptJob}
        title={
          receiptJob?.part
            ? `${receiptJob.part.label} cobrada`
            : "Cuenta cobrada"
        }
        onPrint={() => receiptJob && setPrintJob(receiptJob)}
        onClose={dismissReceipt}
      />

      {mpOpen && order && (
        <MpQrDialog
          open
          orderId={order.id}
          amount={total}
          payment={null}
          onPaymentChange={() => undefined}
          onPaid={() => void finishCharged("mp_qr")}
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
