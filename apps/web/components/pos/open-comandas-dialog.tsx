"use client"

import { useState } from "react"
import { Banknote, CreditCard, Landmark, Plus, QrCode, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import { apiClient } from "@/core/api/api.client"
import { errorText, type ManualChargeMethod } from "@/core/api/payments"
import type { PrintableOrder } from "@/features/orders/presentation/components/thermal-receipt"
import { formatARS } from "@/lib/format"

const METHODS: ReadonlyArray<{
  value: ManualChargeMethod
  label: string
  icon: typeof Banknote
}> = [
  { value: "cash", label: "Efectivo", icon: Banknote },
  { value: "transfer", label: "Transferencia", icon: Landmark },
  { value: "card", label: "Tarjeta", icon: CreditCard },
  { value: "qr", label: "QR", icon: QrCode },
]

const timeFormat = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

interface OpenComandasDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  orders: PrintableOrder[]
  loading: boolean
  /** Items in the cart: lets the cashier add a new round to an existing comanda. */
  cartCount: number
  onAddCart: (order: PrintableOrder) => Promise<void>
  /** Called with the paid order (and the cash handed over, if any) so the page can print the ticket. */
  onCharged: (order: PrintableOrder, cashReceived?: number) => void
  onVoid: (order: PrintableOrder) => void
}

/** Comandas of the Caja waiting to be charged (Standard plan: the status belongs to the comanda, not to each item). */
export function OpenComandasDialog({
  open,
  onOpenChange,
  orders,
  loading,
  cartCount,
  onAddCart,
  onCharged,
  onVoid,
}: OpenComandasDialogProps) {
  const [chargingId, setChargingId] = useState<number | null>(null)
  // Picking a method no longer charges: the cashier confirms it (and, for cash, types what the customer hands over).
  const [method, setMethod] = useState<ManualChargeMethod | null>(null)
  const [cashInput, setCashInput] = useState("")
  const [busy, setBusy] = useState(false)

  function startCharging(order: PrintableOrder) {
    setChargingId(order.id)
    setMethod(null)
    setCashInput("")
  }

  async function charge(order: PrintableOrder) {
    if (busy || !method) return
    const total = Number(order.totalAmount)
    const received = Number.parseFloat(cashInput) || 0
    if (method === "cash" && received < total) return
    setBusy(true)
    try {
      const res = await apiClient.post<{ data: PrintableOrder }>(
        `/api/orders/${order.id}/charge`,
        method === "cash"
          ? { paymentMethod: method, cashReceived: received }
          : { paymentMethod: method }
      )
      setChargingId(null)
      onCharged(res.data.data, method === "cash" ? received : undefined)
    } catch (err) {
      toast.error(errorText(err, "No se pudo cobrar la comanda"))
    } finally {
      setBusy(false)
    }
  }

  async function addCart(order: PrintableOrder) {
    if (busy) return
    setBusy(true)
    try {
      await onAddCart(order)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Comandas abiertas"
      description="Sin cobrar todavía. Al cobrarlas pasan a pagadas."
      className="sm:max-w-5xl"
    >
      {loading && orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Cargando…
        </p>
      ) : orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No hay comandas abiertas.
        </p>
      ) : (
        <ul className="grid max-h-[70vh] grid-cols-1 content-start gap-3 overflow-y-auto pr-1 md:grid-cols-2 lg:grid-cols-3">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-col rounded-xl border border-border bg-card p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {order.customerName ?? "Sin nombre"}{" "}
                    <span className="font-mono text-xs font-normal text-muted-foreground">
                      #{order.ticketNumber}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {timeFormat.format(new Date(order.createdAt))}
                    {order.createdBy ? ` · ${order.createdBy.name}` : ""}
                  </p>
                </div>
                <span className="text-base font-semibold tabular-nums">
                  {formatARS(Number(order.totalAmount))}
                </span>
              </div>

              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                {order.items.map((item) => (
                  <li key={item.id}>
                    {item.quantity} × {item.productNameSnapshot}
                    {item.note ? ` — ${item.note}` : ""}
                  </li>
                ))}
              </ul>

              {chargingId === order.id ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs font-medium">
                    Cobrar {formatARS(Number(order.totalAmount))} con:
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {METHODS.map(({ value, label, icon: Icon }) => (
                      <Button
                        key={value}
                        type="button"
                        variant="outline"
                        disabled={busy}
                        aria-pressed={method === value}
                        onClick={() => setMethod(value)}
                        className={cn(
                          "gap-1.5",
                          method === value &&
                            "border-primary bg-accent text-primary-ink"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </Button>
                    ))}
                  </div>
                  {method === "cash" && (
                    <CashFields
                      total={Number(order.totalAmount)}
                      value={cashInput}
                      onChange={setCashInput}
                    />
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void charge(order)}
                      disabled={
                        busy ||
                        !method ||
                        (method === "cash" &&
                          (Number.parseFloat(cashInput) || 0) <
                            Number(order.totalAmount))
                      }
                    >
                      Confirmar cobro
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setChargingId(null)}
                      disabled={busy}
                    >
                      Volver
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => startCharging(order)}
                    disabled={busy}
                  >
                    Cobrar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || cartCount === 0}
                    onClick={() => void addCart(order)}
                    title={
                      cartCount === 0
                        ? "Cargá productos en el carrito para agregarlos"
                        : undefined
                    }
                    className="gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar carrito
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onVoid(order)}
                    className="ml-auto gap-1 text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                    Anular
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </ResponsiveDialog>
  )
}

/** Amount handed over by the customer, quick amounts and the change to give back. */
function CashFields({
  total,
  value,
  onChange,
}: {
  total: number
  value: string
  onChange: (value: string) => void
}) {
  const received = Number.parseFloat(value) || 0
  const change = Math.max(0, received - total)
  const quick: ReadonlyArray<readonly [string, number]> = [
    ["Exacto", total],
    ["$10.000", 10000],
    ["$20.000", 20000],
    ["$50.000", 50000],
  ]
  return (
    <div className="space-y-2">
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        autoFocus
        placeholder="Monto que entrega el cliente"
        aria-label="Monto recibido"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {quick.map(([label, amount]) => (
          <button
            key={label}
            type="button"
            onClick={() => onChange(String(amount))}
            className={cn(
              "h-8 rounded-lg border px-3 text-xs font-medium tabular-nums transition-colors",
              received === amount
                ? "border-primary bg-accent text-primary-ink"
                : "border-border bg-card text-foreground hover:bg-muted"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-xl bg-success-bg px-3 py-2 text-success-ink">
        <span className="text-xs font-medium">Vuelto a entregar</span>
        <span className="text-base font-semibold tabular-nums">
          {formatARS(change)}
        </span>
      </div>
      {value !== "" && received < total && (
        <p className="text-xs text-destructive">
          El monto es menor al total a cobrar.
        </p>
      )}
    </div>
  )
}
