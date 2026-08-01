"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { AlertTriangle, Flame, Snowflake, ThermometerSun } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn, formatZAR } from "@/lib/utils"
import { updateLeadStatus } from "@/lib/leads/actions"
import {
  BOARD_COLUMNS,
  statusToColumn,
  type BoardColumn,
  type BoardColumnId,
} from "@/lib/leads/board"
import type { LeadStatus } from "@/lib/database.types"

export interface BoardLead {
  id: string
  full_name: string
  status: LeadStatus
  lead_score: "hot" | "warm" | "cold" | null
  budget_min: number | null
  budget_max: number | null
  source: string
  fica_status: string
  ficaMissing: boolean
}

const scoreIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  hot: Flame,
  warm: ThermometerSun,
  cold: Snowflake,
}
const scoreColor: Record<string, string> = {
  hot: "text-rose-600",
  warm: "text-amber-600",
  cold: "text-sky-600",
}

function LeadCard({ lead, isDragging }: { lead: BoardLead; isDragging?: boolean }) {
  const ScoreIcon = lead.lead_score ? scoreIcon[lead.lead_score] : null
  return (
    <div
      className={cn(
        "rounded-md border bg-white p-3 shadow-sm transition-shadow",
        isDragging && "opacity-50",
        "hover:shadow-md cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/dashboard/leads/${lead.id}`}
          className="text-sm font-medium leading-tight hover:underline"
        >
          {lead.full_name}
        </Link>
        {ScoreIcon && lead.lead_score && (
          <ScoreIcon
            className={cn("h-4 w-4 shrink-0", scoreColor[lead.lead_score])}
            aria-label={`${lead.lead_score} lead`}
          />
        )}
      </div>
      {lead.budget_min || lead.budget_max ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {formatZAR(lead.budget_min)} – {formatZAR(lead.budget_max)}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="text-[10px] capitalize">
          {lead.source.replace("_", " ")}
        </Badge>
        {lead.lead_score && (
          <Badge
            variant="outline"
            className={cn(
              "text-[10px] uppercase",
              lead.lead_score === "hot" && "border-rose-200 text-rose-700",
              lead.lead_score === "warm" && "border-amber-200 text-amber-700",
              lead.lead_score === "cold" && "border-sky-200 text-sky-700",
            )}
          >
            {lead.lead_score}
          </Badge>
        )}
        {lead.ficaMissing && (
          <Badge variant="destructive" className="text-[10px]">
            <AlertTriangle className="mr-1 h-3 w-3" /> FICA missing
          </Badge>
        )}
      </div>
    </div>
  )
}

function DraggableCard({ lead }: { lead: BoardLead }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
  })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners}>
      <LeadCard lead={lead} isDragging={isDragging} />
    </div>
  )
}

function ColumnDroppable({
  column,
  leads,
}: {
  column: BoardColumn
  leads: BoardLead[]
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id })
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex h-full min-w-[260px] flex-1 flex-col rounded-lg border border-t-4 bg-slate-50",
        column.accent,
        isOver && "ring-2 ring-sky-400",
      )}
    >
      <div className="flex items-center justify-between px-3 py-2">
        <h3 className="text-sm font-semibold">{column.title}</h3>
        <Badge variant="secondary" className="text-[10px]">
          {leads.length}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {leads.length === 0 ? (
          <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
            Drop a card here
          </p>
        ) : (
          leads.map((l) => <DraggableCard key={l.id} lead={l} />)
        )}
      </div>
    </div>
  )
}

export function KanbanBoard({ initialLeads }: { initialLeads: BoardLead[] }) {
  const [leads, setLeads] = useState<BoardLead[]>(initialLeads)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  )

  const grouped = useMemo(() => {
    const map: Record<BoardColumnId, BoardLead[]> = {
      new_portal_lead: [],
      contacted: [],
      viewing_scheduled: [],
      offer_pending: [],
      closed_transfer: [],
    }
    for (const l of leads) {
      map[statusToColumn(l.status)].push(l)
    }
    return map
  }, [leads])

  function findColumnForLead(leadId: string): BoardColumnId | null {
    for (const c of BOARD_COLUMNS) {
      if (grouped[c.id].some((l) => l.id === leadId)) return c.id
    }
    return null
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null)
    const leadId = String(e.active.id)
    const overId = e.over ? String(e.over.id) : null
    if (!overId) return
    const targetColumn = BOARD_COLUMNS.find((c) => c.id === overId)
    if (!targetColumn) return
    const currentColumn = findColumnForLead(leadId)
    if (!currentColumn || currentColumn === targetColumn.id) return

    const lead = leads.find((l) => l.id === leadId)
    if (!lead) return

    const previousStatus = lead.status
    const nextStatus = targetColumn.status

    // Optimistic UI
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: nextStatus } : l)),
    )

    startTransition(async () => {
      const result = await updateLeadStatus(leadId, nextStatus)
      if (!result.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, status: previousStatus } : l)),
        )
      }
    })
  }

  const activeLead = activeId ? leads.find((l) => l.id === activeId) ?? null : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <div className="flex h-[calc(100vh-220px)] gap-4 overflow-x-auto pb-4">
        {BOARD_COLUMNS.map((column) => (
          <ColumnDroppable
            key={column.id}
            column={column}
            leads={grouped[column.id]}
          />
        ))}
      </div>
      <DragOverlay>
        {activeLead ? <LeadCard lead={activeLead} isDragging /> : null}
      </DragOverlay>
    </DndContext>
  )
}
