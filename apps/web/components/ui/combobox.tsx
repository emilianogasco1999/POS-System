"use client"

import * as React from "react"
import { Check, ChevronsUpDown, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export interface ComboboxOption {
  value: number | string
  label: string
}

interface ComboboxProps {
  id?: string
  value: number | string | null | undefined
  onChange: (value: number | string) => void
  options: ComboboxOption[]
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  invalid?: boolean
  className?: string
}

/**
 * Searchable select. The list opens in the normal flow (not a floating layer) so it also works
 * inside dialogs and drawers that scroll or clip their content.
 */
export function Combobox({
  id,
  value,
  onChange,
  options,
  placeholder = "Elegí una opción",
  searchPlaceholder = "Buscar...",
  emptyText = "Sin resultados",
  invalid,
  className,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [active, setActive] = React.useState(0)
  const searchRef = React.useRef<HTMLInputElement>(null)

  const selected = options.find((o) => o.value === value)
  const normalized = query.trim().toLowerCase()
  const visible = normalized
    ? options.filter((o) => o.label.toLowerCase().includes(normalized))
    : options

  React.useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  const close = () => {
    setOpen(false)
    setQuery("")
    setActive(0)
  }

  const choose = (option: ComboboxOption) => {
    onChange(option.value)
    close()
  }

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, visible.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const option = visible[active]
      if (option) choose(option)
    } else if (e.key === "Escape") {
      // Close only the list: the surrounding dialog must stay open.
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          "flex h-9 w-full items-center justify-between rounded-lg border bg-background px-3 text-left text-sm",
          invalid ? "border-destructive" : "border-input"
        )}
      >
        <span className={cn("truncate", !selected && "text-muted-foreground")}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="rounded-lg border border-border bg-card p-1.5 shadow-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onSearchKeyDown}
              placeholder={searchPlaceholder}
              className="h-8 rounded-md pl-8"
            />
          </div>
          <ul role="listbox" className="mt-1.5 max-h-48 overflow-y-auto">
            {visible.length === 0 && (
              <li className="px-2 py-2 text-sm text-muted-foreground">
                {emptyText}
              </li>
            )}
            {visible.map((option, index) => (
              <li
                key={option.value}
                role="option"
                aria-selected={option.value === value}
              >
                <button
                  type="button"
                  onClick={() => choose(option)}
                  onMouseEnter={() => setActive(index)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm",
                    index === active && "bg-accent"
                  )}
                >
                  <span className="truncate">{option.label}</span>
                  {option.value === value && (
                    <Check className="ml-2 h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
