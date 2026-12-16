import * as React from "react"
import { cn } from "cn"

/** Keyboard shortcut hint: monospace keycap, quiet by default. */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 items-center rounded border border-border bg-card px-1.5 font-mono text-[11px] font-normal text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Kbd }
