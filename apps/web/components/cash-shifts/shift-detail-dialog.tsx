"use client"

import { useEffect, useState } from "react"
import { ORDER_ORIGIN_LABELS, type OrderOrigin } from "@tano/shared"
import { Loader2 } from "lucide-react"
import { ResponsiveDialog } from "@/components/ui/responsive-dialog"
import {
  fetchShiftDetail,
  fetchShiftOrders,
  type ClosedShiftDetail,
  type ShiftOrder,
  type ShiftOrders,
  type ShiftRow,
} from "@/core/api/cash-shifts"
import { formatARS, usePosStore } from "@/core/store/pos.store"
import { PrepBadge, PrepOperatorNote } from "@/components/tables/prep-badge"
import { DifferenceBadge } from "./difference-badge"
import { METHOD_LABELS, SalesByMethodGrid } from "./sales-by-method"

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—"
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso))
}

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-semibold" : "font-medium"}>{value}</span>
    </div>
  )
}

const ORDER_STATUS_LABELS: Record<ShiftOrder["status"], string> = {
  paid: "Pagada",
  cancelled: "Anulada",
  open: "Abierta",
  pending: "Pendiente",
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso))
}

/** One sale of the shift: who and where, what was sold, how it was paid and its state. */
function ShiftOrderRow({
  order,
  showPrep,
}: {
  order: ShiftOrder
  showPrep: boolean
}) {
  const cancelled = order.status === "cancelled"
  const place =
    order.origin === "table"
      ? [order.tableName, order.tableArea].filter(Boolean).join(" · ")
      : order.origin === "account"
        ? order.accountName
        : order.customerName
          ? `${ORDER_ORIGIN_LABELS[order.origin]} · ${order.customerName}`
          : null
  const method =
    order.splits.length > 0
      ? `Dividida: ${
          order.splits
            .filter((p) => p.status === "paid" && p.paymentMethod)
            .map((p) => METHOD_LABELS[p.paymentMethod!])
            .join(", ") || "sin pagar"
        }`
      : METHOD_LABELS[order.paymentMethod]
  return (
    <li className="space-y-1 px-3 py-2.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-medium">
          #{order.ticketNumber}
          <span className="font-normal text-muted-foreground">
            {" "}
            · {formatTime(order.createdAt)}
            {` · ${place || ORDER_ORIGIN_LABELS[order.origin]}`}
            {order.createdBy ? ` · ${order.createdBy.name}` : ""}
          </span>
        </p>
        <span
          className={
            cancelled
              ? "font-medium text-muted-foreground tabular-nums line-through"
              : "font-medium tabular-nums"
          }
        >
          {formatARS(order.totalAmount)}
        </span>
      </div>
      {showPrep && !cancelled ? (
        <ul className="space-y-1 pt-0.5 text-xs">
          {order.items.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground"
            >
              <span>
                {i.quantity} × {i.productName}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <PrepOperatorNote
                  pickedUpBy={i.pickedUpBy}
                  deliveredBy={i.deliveredBy}
                />
                {i.prepStatus && <PrepBadge status={i.prepStatus} />}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          {order.items.map((i) => `${i.quantity} × ${i.productName}`).join(", ")}
        </p>
      )}
      <p className="text-xs">
        <span
          className={
            cancelled ? "font-semibold text-destructive" : "font-semibold"
          }
        >
          {ORDER_STATUS_LABELS[order.status]}
        </span>
        <span className="text-muted-foreground"> · {method}</span>
      </p>
    </li>
  )
}

function ShiftDetailBody({
  shift,
  isPremium,
}: {
  shift: ShiftRow
  isPremium: boolean
}) {
  const [detail, setDetail] = useState<ClosedShiftDetail | null>(null)
  const [sales, setSales] = useState<ShiftOrders | null>(null)
  const [salesFailed, setSalesFailed] = useState(false)
  const [originFilter, setOriginFilter] = useState<OrderOrigin | "all">("all")
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    // Independent loads: if the sales list fails, the arqueo and totals still show.
    fetchShiftDetail(shift.id)
      .then((d) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setFailed(true))
    fetchShiftOrders(shift.id)
      .then((o) => !cancelled && setSales(o))
      .catch(() => !cancelled && setSalesFailed(true))
    return () => {
      cancelled = true
    }
  }, [shift.id])

  const visibleOrders = (sales?.orders ?? []).filter(
    (o) => originFilter === "all" || o.origin === originFilter
  )

  if (failed) {
    return (
      <p className="py-6 text-center text-sm text-destructive">
        No se pudo cargar el detalle del turno.
      </p>
    )
  }
  if (!detail) {
    return (
      <div className="flex justify-center py-8">
        <Loader2
          className="h-5 w-5 animate-spin text-muted-foreground"
          aria-label="Cargando"
        />
      </div>
    )
  }

  return (
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
          <p className="text-xs text-muted-foreground">
            Abrió {shift.openedBy.name} ·{" "}
            {shift.closedBy ? `Cerró ${shift.closedBy.name}` : "En curso"}
          </p>

          <section>
            <h3 className="mb-1 text-sm font-medium">Arqueo</h3>
            {detail.blindCount ? (
              <div className="divide-y divide-border rounded-xl border border-border px-3">
                <Row label="Apertura" value={formatARS(detail.openingCash)} />
                <p className="py-2 text-xs text-muted-foreground">
                  Conteo ciego: el efectivo se muestra al cerrar el turno.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-border rounded-xl border border-border px-3">
                  <Row label="Apertura" value={formatARS(detail.openingCash)} />
                  <Row
                    label="Ventas en efectivo"
                    value={formatARS(detail.cashSales ?? 0)}
                  />
                  <Row
                    label="Ingresos"
                    value={formatARS(detail.movementsIn ?? 0)}
                  />
                  <Row
                    label="Egresos"
                    value={formatARS(detail.movementsOut ?? 0)}
                  />
                  <Row
                    label={shift.closedAt ? "Esperado" : "Esperado hasta ahora"}
                    value={formatARS(detail.expectedCash ?? 0)}
                    strong
                  />
                  {shift.closedAt && (
                    <Row
                      label="Declarado"
                      value={formatARS(detail.declaredCash ?? 0)}
                      strong
                    />
                  )}
                </div>
                {shift.closedAt && (
                  <div className="mt-2">
                    <DifferenceBadge difference={detail.cashDifference ?? 0} />
                  </div>
                )}
                {detail.notes && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Notas: {detail.notes}
                  </p>
                )}
              </>
            )}
          </section>

          <section>
            <h3 className="mb-1 text-sm font-medium">
              Ventas por medio de pago ({shift.ordersCount}{" "}
              {shift.ordersCount === 1 ? "venta" : "ventas"})
            </h3>
            <SalesByMethodGrid
              salesByMethod={detail.salesByMethod}
              hideCash={detail.blindCount}
            />
          </section>

          <section>
            <h3 className="mb-1 text-sm font-medium">
              Ventas del turno
              {sales
                ? ` (${sales.orders.length}${sales.truncated ? "+" : ""})`
                : ""}
            </h3>
            {salesFailed ? (
              <p className="text-sm text-destructive">
                No se pudieron cargar las ventas del turno.
              </p>
            ) : !sales ? (
              <Loader2
                className="h-4 w-4 animate-spin text-muted-foreground"
                aria-label="Cargando ventas"
              />
            ) : (
              <>
                {sales.cashHidden && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Las ventas en efectivo se muestran al cerrar el turno.
                  </p>
                )}
                {sales.truncated && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Se muestran las {sales.orders.length} ventas más recientes;
                    el turno tiene más.
                  </p>
                )}
                {sales.byOrigin.length > 0 && (
                  <div
                    className="mb-3 flex flex-wrap gap-2"
                    role="group"
                    aria-label="Filtrar por origen"
                  >
                    {[
                      {
                        origin: "all" as const,
                        ordersCount: sales.byOrigin.reduce(
                          (n, o) => n + o.ordersCount,
                          0
                        ),
                        total: sales.byOrigin.reduce((n, o) => n + o.total, 0),
                      },
                      ...sales.byOrigin,
                    ].map((entry) => (
                      <button
                        key={entry.origin}
                        type="button"
                        onClick={() => setOriginFilter(entry.origin)}
                        aria-pressed={originFilter === entry.origin}
                        className={
                          originFilter === entry.origin
                            ? "rounded-xl border border-primary bg-accent px-3 py-1.5 text-left text-xs"
                            : "rounded-xl border border-border bg-background px-3 py-1.5 text-left text-xs hover:bg-secondary/40"
                        }
                      >
                        <span className="block font-semibold">
                          {entry.origin === "all"
                            ? "Todas"
                            : ORDER_ORIGIN_LABELS[entry.origin]}{" "}
                          · {entry.ordersCount}
                        </span>
                        <span className="tabular-nums">
                          {formatARS(entry.total)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {visibleOrders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {originFilter === "all"
                      ? "Este turno no tuvo ventas."
                      : "No hay ventas de este origen."}
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {visibleOrders.map((order) => (
                      <ShiftOrderRow
                        key={order.id}
                        order={order}
                        showPrep={isPremium}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <section>
            <h3 className="mb-1 text-sm font-medium">Movimientos de caja</h3>
            {(detail.movements ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Este turno no tuvo movimientos.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {(detail.movements ?? []).map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(m.createdAt)} · {m.createdBy.name}
                      </p>
                    </div>
                    <span
                      className={
                        m.type === "out"
                          ? "font-medium text-destructive-ink"
                          : "font-medium"
                      }
                    >
                      {m.type === "out" ? "−" : "+"}
                      {formatARS(m.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
  )
}

export function ShiftDetailDialog({
  shift,
  onClose,
}: {
  shift: ShiftRow | null
  onClose: () => void
}) {
  const tenant = usePosStore((s) => s.tenant)
  const isPremium = tenant?.plan === "premium"

  return (
    <ResponsiveDialog
      open={Boolean(shift)}
      onOpenChange={(o) => !o && onClose()}
      title={shift ? `Turno #${shift.shiftNumber} — ${shift.cashRegisterName}` : "Turno"}
      description={
        shift
          ? `${formatDateTime(shift.openedAt)} a ${shift.closedAt ? formatDateTime(shift.closedAt) : "En curso"}`
          : undefined
      }
      className="sm:max-w-4xl"
    >
      {shift && (
        <ShiftDetailBody key={shift.id} shift={shift} isPremium={isPremium} />
      )}
    </ResponsiveDialog>
  )
}
