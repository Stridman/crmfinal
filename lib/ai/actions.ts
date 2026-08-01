"use server"

/**
 * Server actions that drive the AI response agent.
 *
 * - `analyzeLeadServerAction(leadId)`  — re-runs the AI analysis on demand
 *   (used by the lead detail page's "Re-analyse" button).
 *
 * - The `lead.created` event handler (in `lib/events.ts`) automatically
 *   calls `runLeadAnalysis()` for every new lead created via the
 *   portal webhook, so this file is the single source of truth.
 */

import { createClient } from "@supabase/supabase-js"
import { analyzeAndDraftLead, type LeadAnalysis } from "@/lib/ai/provider"
import { logger } from "@/lib/logger"
import type { Database } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error("Missing Supabase env vars")
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

type LeadRow = {
  id: string
  agency_id: string
  full_name: string
  email: string | null
  phone: string | null
  notes: string | null
  source: string
  budget_min: number | null
  budget_max: number | null
  preferred_areas: string[] | null
  assigned_agent_id: string | null
}

type PropertyRow = {
  id: string
  title: string
  address_line1: string | null
  suburb: string | null
  city: string | null
  province: string | null
  price: number
  bedrooms: number | null
  bathrooms: number | null
  listed_by_agent_id: string | null
}

type AgentRow = {
  full_name: string
  email: string | null
}

function buildPropertyAddress(p: {
  address_line1: string | null
  suburb: string | null
  city: string | null
  province: string | null
}) {
  return [p.address_line1, p.suburb, p.city, p.province].filter(Boolean).join(", ")
}

/**
 * Run the full AI pipeline on a single lead:
 *   1. Load the lead + its matched property (and assigned agent).
 *   2. Call the LLM to extract intent, score, and draft.
 *   3. Persist the result back onto the lead.
 *   4. Append an outbound interaction so the timeline shows the draft.
 *
 * Safe to call multiple times — always overwrites the previous AI result.
 */
export async function runLeadAnalysis(leadId: string): Promise<LeadAnalysis | null> {
  const supabase = makeServiceClient()
  const startedAt = Date.now()

  // 1. Load the lead.
  const { data: leadData, error: leadError } = await supabase
    .from("leads")
    .select(
      "id, agency_id, full_name, email, phone, notes, source, budget_min, budget_max, preferred_areas, assigned_agent_id",
    )
    .eq("id", leadId)
    .maybeSingle<LeadRow>()

  if (leadError || !leadData) {
    logger.error({ leadId, err: leadError }, "ai: lead not found")
    return null
  }
  const lead = leadData

  // Find the most recent interaction to get the matched property id.
  const { data: lastInteraction } = await supabase
    .from("interactions")
    .select("property_id")
    .eq("lead_id", leadId)
    .order("occurred_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ property_id: string | null }>()

  if (!lastInteraction?.property_id) {
    logger.warn({ leadId }, "ai: lead has no matched property; skipping")
    return null
  }

  const { data: propertyData, error: propertyError } = await supabase
    .from("properties")
    .select(
      "id, title, address_line1, suburb, city, province, price, bedrooms, bathrooms, listed_by_agent_id",
    )
    .eq("id", lastInteraction.property_id)
    .maybeSingle<PropertyRow>()

  if (propertyError || !propertyData) {
    logger.error({ leadId, err: propertyError }, "ai: matched property not found")
    return null
  }
  const property = propertyData

  // The signing agent is whoever is listed on the property; fall back
  // to whoever the lead is assigned to.
  let agent: AgentRow | undefined
  const agentId = property.listed_by_agent_id ?? lead.assigned_agent_id
  if (agentId) {
    const { data: agentRow } = await supabase
      .from("agents")
      .select("full_name, email")
      .eq("id", agentId)
      .maybeSingle<AgentRow>()
    if (agentRow) agent = agentRow
  }

  // 2. Run the LLM.
  const result = await analyzeAndDraftLead({
    lead: {
      full_name: lead.full_name,
      email: lead.email,
      phone: lead.phone,
      message: lead.notes,
      source: lead.source,
      budget_min: lead.budget_min,
      budget_max: lead.budget_max,
      preferred_areas: lead.preferred_areas,
    },
    property: {
      title: property.title,
      address: buildPropertyAddress(property),
      price: property.price,
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      suburbs: property.suburb,
      city: property.city,
      province: property.province,
    },
    agent,
  })

  // 3. Persist.
  const { error: updateError } = await supabase
    .from("leads")
    .update({
      intent: result.intent,
      timeline: result.timeline,
      specific_needs: result.specific_needs,
      lead_score: result.score,
      lead_score_reason: result.score_reason,
      ai_draft_subject: result.draft_subject,
      ai_draft_body: result.draft_body,
      ai_analyzed_at: new Date().toISOString(),
      ai_model: result.model,
    } as never)
    .eq("id", leadId)

  if (updateError) {
    logger.error({ leadId, err: updateError }, "ai: failed to persist analysis")
    return result
  }

  // 4. Append the draft as a draft interaction so it shows on the timeline.
  await supabase.from("interactions").insert({
    agency_id: lead.agency_id,
    lead_id: lead.id,
    property_id: property.id,
    channel: "system",
    direction: "outbound",
    subject: `AI draft (${result.score}): ${result.draft_subject}`,
    body: result.draft_body,
    metadata: {
      kind: "ai_draft",
      intent: result.intent,
      timeline: result.timeline,
      specific_needs: result.specific_needs,
      lead_score: result.score,
      lead_score_reason: result.score_reason,
      model: result.model,
    },
  } as never)

  logger.info(
    { leadId, score: result.score, model: result.model, elapsedMs: Date.now() - startedAt },
    "ai: analysis persisted",
  )

  return result
}

/**
 * Public-facing re-analyse server action.  Used by the lead detail page
 * so an agent can regenerate the AI draft with the latest context.
 */
export async function analyzeLeadServerAction(leadId: string) {
  return runLeadAnalysis(leadId)
}
