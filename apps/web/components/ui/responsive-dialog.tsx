"use client"

import * as React from "react"
import { useMediaQuery } from "@/hooks/use-media-query"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const RequestCloseContext = React.createContext<() => void>(() => undefined)

/**
 * Close request for the surrounding ResponsiveDialog. Use it in "Cancelar" buttons so they ask for
 * confirmation exactly like the X, the overlay and Esc do when the dialog has unsaved changes.
 */
export function useRequestClose(): () => void {
  return React.useContext(RequestCloseContext)
}

/** "Cancelar" button that goes through the same unsaved-changes confirmation as the X and Esc. */
export function DialogCancelButton({
  children = "Cancelar",
}: {
  children?: React.ReactNode
}) {
  const requestClose = useRequestClose()
  return (
    <Button type="button" variant="outline" onClick={requestClose}>
      {children}
    </Button>
  )
}

interface ResponsiveDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  headerIcon?: React.ReactNode
  centeredHeader?: boolean
  className?: string
  /** True while the form has unsaved changes: closing then asks before discarding them. */
  confirmClose?: boolean
  children: React.ReactNode
}

export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  headerIcon,
  centeredHeader = false,
  className,
  confirmClose = false,
  children,
}: ResponsiveDialogProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)")
  const [askDiscard, setAskDiscard] = React.useState(false)

  const requestClose = React.useCallback(() => {
    if (confirmClose) setAskDiscard(true)
    else onOpenChange(false)
  }, [confirmClose, onOpenChange])

  const handleOpenChange = (next: boolean) => {
    if (next) onOpenChange(true)
    else requestClose()
  }

  const discard = () => {
    setAskDiscard(false)
    onOpenChange(false)
  }

  const confirm = (
    <Dialog open={askDiscard} onOpenChange={setAskDiscard}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>¿Cerrar sin guardar?</DialogTitle>
          <DialogDescription>
            Vas a perder todo lo que cargaste en este formulario.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setAskDiscard(false)}
          >
            Seguir editando
          </Button>
          <Button type="button" variant="destructive" onClick={discard}>
            Descartar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )

  if (isDesktop) {
    return (
      <RequestCloseContext.Provider value={requestClose}>
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogContent className={cn("sm:max-w-md", className)}>
            <DialogHeader
              className={cn(centeredHeader && "items-center text-center")}
            >
              {headerIcon}
              <DialogTitle>{title}</DialogTitle>
              {description && (
                <DialogDescription>{description}</DialogDescription>
              )}
            </DialogHeader>
            {children}
          </DialogContent>
        </Dialog>
        {confirm}
      </RequestCloseContext.Provider>
    )
  }

  return (
    <RequestCloseContext.Provider value={requestClose}>
      <Drawer open={open} onOpenChange={handleOpenChange} showSwipeHandle>
        <DrawerContent className="max-h-[92vh]">
          <DrawerHeader
            className={cn(
              centeredHeader ? "items-center text-center" : "text-left"
            )}
          >
            {headerIcon}
            <DrawerTitle>{title}</DrawerTitle>
            {description && (
              <DrawerDescription>{description}</DrawerDescription>
            )}
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6">{children}</div>
        </DrawerContent>
      </Drawer>
      {confirm}
    </RequestCloseContext.Provider>
  )
}
