"use server"

/**
 * Server actions for the leads board / Kanban view.
 */

import { createClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import type { LeadStatus } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * Update a lead's status (used by the Kanban board when a card is
 * dropped into a new column).  Also logs an `interaction` of type
 * `system` so the timeline reflects the move.
 */
export async function updateLeadStatus(leadId: string, newStatus: LeadStatus) {
  const supabase = makeServiceClient()

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, agency_id, status")
    .eq("id", leadId)
    .maybeSingle<{ id: string; agency_id: string; status: string }>()
  if (leadError || !lead) {
    return { ok: false as const, error: leadError?.message ?? "Lead not found" }
  }
  if (lead.status === newStatus) {
    return { ok: true as const, unchanged: true as const }
  }

  const { error: updateError } = await supabase
    .from("leads")
    .update({ status: newStatus } as never)
    .eq("id", leadId)
  if (updateError) {
    logger.error({ err: updateError, leadId, newStatus }, "leads: status update failed")
    return { ok: false as const, error: updateError.message }
  }

  await supabase.from("interactions").insert({
    agency_id: lead.agency_id,
    lead_id: lead.id,
    channel: "system",
    direction: "internal",
    subject: `Status changed: ${lead.status} → ${newStatus}`,
    body: null,
    metadata: { from: lead.status, to: newStatus, source: "kanban" },
  } as never)

  revalidatePath("/dashboard")
  revalidatePath("/dashboard/board")
  revalidatePath("/dashboard/leads")
  revalidatePath(`/dashboard/leads/${leadId}`)

  return { ok: true as const }
}
