"use client"

import { useCallback, useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import {
  createProductSchema,
  type CreateProductInput,
  type ProductStation,
} from "@tano/shared"
import {
  CupSoda,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  UtensilsCrossed,
} from "lucide-react"
import { toast } from "sonner"
import { PosShell } from "@/components/layout/pos-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import {
  DialogCancelButton,
  ResponsiveDialog,
} from "@/components/ui/responsive-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { apiClient } from "@/core/api/api.client"
import { formatARS } from "@/core/store/pos.store"
import { cn } from "@/lib/utils"

interface CategoryItem {
  id: number
  name: string
}

interface ProductItem {
  id: number
  name: string
  description: string | null
  price: string | number
  imageUrl: string | null
  isAvailable: boolean
  station: ProductStation
  category: CategoryItem
}

const STATION_LABEL: Record<ProductStation, string> = {
  bar: "Barra",
  kitchen: "Cocina",
}
const EMPTY_PRODUCT = {
  name: "",
  description: "",
  price: 0,
  station: "bar" as const,
  isAvailable: true,
}

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductItem[]>([])
  const [categories, setCategories] = useState<CategoryItem[]>([])
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<"all" | "avail" | "paused">("all")
  const [categoryFilter, setCategoryFilter] = useState<number | "all">("all")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProductItem | null>(null)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [categoryName, setCategoryName] = useState("")

  const form = useForm<
    z.input<typeof createProductSchema>,
    unknown,
    CreateProductInput
  >({
    resolver: zodResolver(createProductSchema),
    defaultValues: EMPTY_PRODUCT,
  })

  const loadCatalog = useCallback(async () => {
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        apiClient.get<{ data: ProductItem[] }>("/api/products"),
        apiClient.get<{ data: CategoryItem[] }>("/api/categories"),
      ])
      setProducts(productsRes.data.data)
      setCategories(categoriesRes.data.data)
    } catch {
      toast.error("No se pudo cargar el catálogo")
    }
  }, [])

  useEffect(() => {
    loadCatalog()
  }, [loadCatalog])

  const toggleAvailability = async (product: ProductItem) => {
    const next = !product.isAvailable
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, isAvailable: next } : p))
    )
    try {
      await apiClient.patch(`/api/products/${product.id}`, {
        isAvailable: next,
      })
      toast.success(
        next ? `"${product.name}" disponible` : `"${product.name}" pausado`
      )
    } catch {
      toast.error("Error al actualizar disponibilidad")
      await loadCatalog()
    }
  }

  const openCreate = () => {
    setEditing(null)
    form.reset(EMPTY_PRODUCT)
    setFormOpen(true)
  }

  const openEdit = (product: ProductItem) => {
    setEditing(product)
    form.reset({
      name: product.name,
      description: product.description ?? "",
      price: Number(product.price),
      categoryId: product.category.id,
      station: product.station,
      isAvailable: product.isAvailable,
    })
    setFormOpen(true)
  }

  const onSubmitProduct = async (values: CreateProductInput) => {
    const body = { ...values, description: values.description || null }
    try {
      if (editing) {
        await apiClient.patch(`/api/products/${editing.id}`, body)
        toast.success(`Producto "${values.name}" actualizado`)
      } else {
        await apiClient.post("/api/products", {
          ...body,
          imageUrl: values.imageUrl || null,
        })
        toast.success(`Producto "${values.name}" creado`)
      }
      setFormOpen(false)
      await loadCatalog()
    } catch {
      toast.error("No se pudo guardar el producto")
    }
  }

  const openCategory = () => {
    setCategoryName("")
    setCategoryOpen(true)
  }

  const onCreateCategory = async () => {
    const name = categoryName.trim()
    if (!name) return
    try {
      await apiClient.post("/api/categories", { name })
      toast.success(`Categoría "${name}" creada`)
      setCategoryName("")
      setCategoryOpen(false)
      await loadCatalog()
    } catch {
      toast.error("No se pudo crear la categoría (¿ya existe?)")
    }
  }

  const filtered = products.filter((d) => {
    if (!d.name.toLowerCase().includes(search.toLowerCase())) return false
    if (categoryFilter !== "all" && d.category.id !== categoryFilter)
      return false
    if (filter === "avail") return d.isAvailable
    if (filter === "paused") return !d.isAvailable
    return true
  })

  return (
    <PosShell
      title="Catálogo de Productos"
      rightSlot={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={openCategory}
            className="h-9 gap-1.5 rounded-xl"
          >
            <FolderPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Nueva Categoría</span>
          </Button>
          <Button onClick={openCreate} className="h-9 gap-1.5 rounded-xl">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Nuevo Producto</span>
            <span className="sm:hidden">Nuevo</span>
          </Button>
        </div>
      }
    >
      <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight">
              Bebidas y Comidas
            </h2>
            <p className="text-sm text-muted-foreground">
              Administrá precios y pausá productos en tiempo real sin borrar
              historial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl bg-secondary p-1">
              {(
                [
                  ["all", `Todos (${products.length})`],
                  ["avail", "Disponibles"],
                  ["paused", "Pausados"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    filter === k
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="h-9 rounded-xl pl-9"
              />
            </div>
          </div>
        </div>

        {categories.length > 0 && (
          <div
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"
            aria-label="Filtrar por categoría"
          >
            {(
              [
                ["all", "Todas", products.length],
                ...categories.map(
                  (c) =>
                    [
                      c.id,
                      c.name,
                      products.filter((p) => p.category.id === c.id).length,
                    ] as const
                ),
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                  categoryFilter === key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {label} ({count})
              </button>
            ))}
          </div>
        )}

        {filtered.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No hay productos con estos filtros.
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((product) => {
            const StationIcon =
              product.station === "kitchen" ? UtensilsCrossed : CupSoda
            return (
              <div
                key={product.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                    <StationIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3
                      className={cn(
                        "truncate text-sm font-semibold",
                        !product.isAvailable &&
                          "text-muted-foreground line-through"
                      )}
                    >
                      {product.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {product.description ?? "Sin descripción"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {product.category.name}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {STATION_LABEL[product.station]}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border pt-3">
                  <span
                    className={cn(
                      "text-base font-bold",
                      product.isAvailable
                        ? "text-primary"
                        : "text-muted-foreground"
                    )}
                  >
                    {formatARS(Number(product.price))}
                  </span>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${product.name}`}
                      onClick={() => openEdit(product)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Badge
                      variant="secondary"
                      className={cn(
                        "text-[10px]",
                        product.isAvailable
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-secondary text-muted-foreground"
                      )}
                    >
                      {product.isAvailable ? "Disponible" : "Pausado"}
                    </Badge>
                    <Switch
                      checked={product.isAvailable}
                      onCheckedChange={() => toggleAvailability(product)}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Modal/Drawer: Nuevo / Editar Producto */}
      <ResponsiveDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? "Editar Producto" : "Nuevo Producto"}
        description={
          editing
            ? "Los cambios de precio no alteran las ventas ya registradas."
            : "Agrega una bebida o comida al catálogo del POS."
        }
        confirmClose={form.formState.isDirty}
      >
        <form
          onSubmit={form.handleSubmit(onSubmitProduct)}
          className="space-y-4"
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="product-name">Nombre *</Label>
              <Input
                id="product-name"
                placeholder="Ej: Hamburguesa clásica"
                {...form.register("name")}
              />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.name.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-price">Precio *</Label>
              <Input
                id="product-price"
                type="number"
                min={0}
                step="0.01"
                {...form.register("price", { valueAsNumber: true })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-category">Categoría *</Label>
              <Combobox
                id="product-category"
                value={form.watch("categoryId")}
                onChange={(v) =>
                  form.setValue("categoryId", Number(v), {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
                options={categories.map((c) => ({
                  value: c.id,
                  label: c.name,
                }))}
                placeholder="Elegí una categoría"
                searchPlaceholder="Buscar categoría..."
                invalid={Boolean(form.formState.errors.categoryId)}
              />
              {form.formState.errors.categoryId && (
                <p className="text-xs text-destructive">Elegí una categoría</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Se prepara en *</Label>
              <div className="flex rounded-lg bg-secondary p-1">
                {(["bar", "kitchen"] as const).map((station) => (
                  <button
                    key={station}
                    type="button"
                    onClick={() => form.setValue("station", station)}
                    className={cn(
                      "flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                      form.watch("station") === station
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {STATION_LABEL[station]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-desc">Descripción (opcional)</Label>
            <Textarea
              id="product-desc"
              rows={2}
              placeholder="Detalle de ingredientes o tamaño..."
              {...form.register("description")}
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
              checked={form.watch("isAvailable")}
              onCheckedChange={(v) => form.setValue("isAvailable", Boolean(v))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <DialogCancelButton />
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {editing ? "Guardar Cambios" : "Guardar Producto"}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal/Drawer: Nueva Categoría */}
      <ResponsiveDialog
        open={categoryOpen}
        onOpenChange={setCategoryOpen}
        title="Nueva Categoría"
        description="Agrupa productos en la carta y en la caja (ej: Tragos, Comidas)."
        confirmClose={categoryName.trim().length > 0}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void onCreateCategory()
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="category-name">Nombre *</Label>
            <Input
              id="category-name"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="Ej: Hamburguesas"
              maxLength={80}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <DialogCancelButton />
            <Button type="submit" disabled={!categoryName.trim()}>
              <FolderPlus className="mr-1 h-4 w-4" />
              Guardar Categoría
            </Button>
          </div>
        </form>
      </ResponsiveDialog>
    </PosShell>
  )
}
