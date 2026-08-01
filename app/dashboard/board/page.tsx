import { createClient } from "@supabase/supabase-js"
import { LayoutDashboard, Sparkles } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { KanbanBoard, type BoardLead } from "./kanban-board"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

import { BOARD_COLUMNS, BOARD_STATUSES } from "@/lib/leads/board"

export default async function BoardPage() {
  const service = makeServiceClient()

  const { data: leads } = await service
    .from("leads")
    .select(
      "id, full_name, status, lead_score, budget_min, budget_max, source, fica_status, ai_analyzed_at",
    )
    .in("status", BOARD_STATUSES)
    .order("created_at", { ascending: false })

  const { data: ficaCounts } = await service
    .from("fica_documents")
    .select("lead_id")
    .not("lead_id", "is", null)

  const ficaByLead = new Map<string, number>()
  for (const row of ficaCounts ?? []) {
    const lid = (row as { lead_id: string | null }).lead_id
    if (!lid) continue
    ficaByLead.set(lid, (ficaByLead.get(lid) ?? 0) + 1)
  }

  const cards: BoardLead[] = (leads ?? []).map((l) => {
    const lead = l as unknown as {
      id: string
      full_name: string
      status: BoardLead["status"]
      lead_score: BoardLead["lead_score"]
      budget_min: number | null
      budget_max: number | null
      source: string
      fica_status: string
      ai_analyzed_at: string | null
    }
    const pastNew = lead.status !== "new" && lead.status !== "contacted"
    const noFica = (ficaByLead.get(lead.id) ?? 0) === 0
    return {
      id: lead.id,
      full_name: lead.full_name,
      status: lead.status,
      lead_score: lead.lead_score,
      budget_min: lead.budget_min,
      budget_max: lead.budget_max,
      source: lead.source,
      fica_status: lead.fica_status,
      ficaMissing: pastNew && noFica,
    }
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <LayoutDashboard className="h-7 w-7 text-sky-600" />
            Agent board
          </h1>
          <p className="text-muted-foreground">
            Drag a card between columns to update the lead's status.
          </p>
        </div>
        <Card className="hidden w-fit border-dashed sm:block">
          <CardContent className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            Cards show the AI lead score and a{" "}
            <strong className="text-rose-600">FICA missing</strong> warning when relevant.
          </CardContent>
        </Card>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-md border border-dashed p-12 text-center text-sm text-muted-foreground">
          No leads on the board yet. Create a lead or wait for portal
          webhooks to deliver them into the "New Portal Lead" column.
        </div>
      ) : (
        <KanbanBoard initialLeads={cards} />
      )}
    </div>
  )
}
