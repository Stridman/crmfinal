/**
 * Kanban board configuration.  Kept in a separate plain module (no
 * "use client" directive) so it can be imported from both server and
 * client components.
 */

import type { LeadStatus } from "@/lib/database.types"

export type BoardColumnId =
  | "new_portal_lead"
  | "contacted"
  | "viewing_scheduled"
  | "offer_pending"
  | "closed_transfer"

export interface BoardColumn {
  id: BoardColumnId
  title: string
  status: LeadStatus
  accent: string
}

export const BOARD_COLUMNS: BoardColumn[] = [
  { id: "new_portal_lead",   title: "New Portal Lead",  status: "new",       accent: "border-t-sky-500" },
  { id: "contacted",         title: "Contacted",         status: "contacted", accent: "border-t-indigo-500" },
  { id: "viewing_scheduled", title: "Viewing Scheduled", status: "viewing",   accent: "border-t-amber-500" },
  { id: "offer_pending",     title: "Offer Pending",     status: "offer",     accent: "border-t-orange-500" },
  { id: "closed_transfer",   title: "Closed / Transfer", status: "converted", accent: "border-t-emerald-500" },
]

export const BOARD_STATUSES: LeadStatus[] = BOARD_COLUMNS.map((c) => c.status)

export function statusToColumn(status: LeadStatus): BoardColumnId {
  const col = BOARD_COLUMNS.find((c) => c.status === status)
  return col?.id ?? "new_portal_lead"
}
