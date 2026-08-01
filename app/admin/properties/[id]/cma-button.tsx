"use client"

import { useState, useTransition } from "react"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CmaModal } from "./cma-modal"
import { generateCMA, type CMAProperty } from "@/lib/cma/actions"

export function CmaButton({ property }: { property: CMAProperty }) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onClick() {
    setOpen(true)
    setError(null)
    startTransition(async () => {
      try {
        const result = await generateCMA(property)
        setOpen(true)
        // Store the result on the modal via a custom event / global state.
        // For simplicity we re-use a small global cache:
        ;(window as unknown as { __cma?: typeof result }).__cma = result
        // Force a re-render by toggling a no-op state via the modal:
        window.dispatchEvent(new CustomEvent("cma:ready", { detail: result }))
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to generate CMA")
      }
    })
  }

  return (
    <>
      <Button onClick={onClick} disabled={isPending}>
        <Sparkles className="mr-2 h-4 w-4" />
        {isPending ? "Generating…" : "Generate CMA"}
      </Button>
      {error && (
        <span className="ml-2 text-sm text-destructive">{error}</span>
      )}
      <CmaModal
        open={open}
        onOpenChange={setOpen}
        propertyId={property.id}
      />
    </>
  )
}
