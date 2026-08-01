"use client"

import { useState, useTransition } from "react"
import { RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { analyzeLeadServerAction } from "@/lib/ai/actions"

export function ReanalyseButton({
  leadId,
  hasDraft,
}: {
  leadId: string
  hasDraft: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onClick() {
    setError(null)
    startTransition(async () => {
      try {
        await analyzeLeadServerAction(leadId)
        router.refresh()
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to analyse lead")
      }
    })
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button onClick={onClick} disabled={isPending} variant={hasDraft ? "outline" : "default"}>
        <RefreshCw className={`mr-2 h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
        {isPending ? "Analysing…" : hasDraft ? "Re-analyse" : "Analyse with AI"}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
