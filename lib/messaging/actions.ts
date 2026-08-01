"use server"

/**
 * Server actions for the agent chat panel.  Wraps the /api/messaging/send
 * pipeline so client components can call it via useTransition.  Renders
 * the same template, logs the interaction, and updates the lead's
 * status — without an HTTP roundtrip.
 */

import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import { createClient } from "@supabase/supabase-js"
import { renderTemplate, statusForTemplate, type MessageTemplateType } from "@/lib/messaging/templates"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface SendMessageInput {
  agencyId: string
  leadId: string
  template: MessageTemplateType
  propertyId?: string
  propertyIds?: string[]
  customMessage?: string
  viewing?: { when: string; where: string }
}

export async function sendMessageAction(input: SendMessageInput) {
  const supabase = makeServiceClient()

  const { data: leadData, error: leadErr } = await supabase
    .from("leads")
    .select("id, agency_id, full_name, phone, whatsapp_number, email, status")
    .eq("id", input.leadId)
    .maybeSingle<{
      id: string
      agency_id: string
      full_name: string
      phone: string | null
      whatsapp_number: string | null
      email: string | null
      status: string
    }>()
  if (leadErr || !leadData) {
    return { ok: false as const, error: "Lead not found" }
  }
  if (leadData.agency_id !== input.agencyId) {
    return { ok: false as const, error: "Lead not found" }
  }

  let property
  const pid = input.propertyId ?? input.propertyIds?.[0]
  if (pid) {
    const { data: propData } = await supabase
      .from("properties")
      .select("id, title, address_line1, suburb, city, province, price, external_url")
      .eq("id", pid)
      .maybeSingle<{
        id: string
        title: string
        address_line1: string | null
        suburb: string | null
        city: string | null
        province: string | null
        price: number
        external_url: string | null
      }>()
    if (propData) property = propData
  }

  const rendered = renderTemplate(input.template, {
    lead: {
      full_name: leadData.full_name,
      phone: leadData.phone,
      whatsapp_number: leadData.whatsapp_number,
      email: leadData.email,
    },
    agency: { name: "" },
    property: property
      ? {
          id: property.id,
          title: property.title,
          address: [property.address_line1, property.suburb, property.city, property.province]
            .filter(Boolean)
            .join(", "),
          price: property.price,
          url: property.external_url ?? undefined,
        }
      : undefined,
    viewing: input.viewing,
    customMessage: input.customMessage,
    propertyIds: input.propertyIds,
  })

  const { data: interaction, error: intErr } = await supabase
    .from("interactions")
    .insert({
      agency_id: input.agencyId,
      lead_id: leadData.id,
      property_id: property?.id ?? null,
      channel: "whatsapp",
      direction: "outbound",
      subject: rendered.subject,
      body: rendered.body,
      external_id: "wa_" + crypto.randomUUID(),
      metadata: {
        template: input.template,
        simulated: true,
        property_ids: input.propertyIds ?? (input.propertyId ? [input.propertyId] : []),
        to: leadData.whatsapp_number ?? leadData.phone ?? null,
      },
    } as never)
    .select("id")
    .single<{ id: string }>()

  if (intErr || !interaction) {
    logger.error({ err: intErr, leadId: input.leadId }, "messaging action: insert failed")
    return { ok: false as const, error: intErr?.message ?? "Failed to log interaction" }
  }

  const nextStatus = statusForTemplate(input.template)
  if (nextStatus && nextStatus !== leadData.status) {
    await supabase
      .from("leads")
      .update({ status: nextStatus } as never)
      .eq("id", leadData.id)
  }

  revalidatePath(`/dashboard/leads/${leadData.id}`)
  return { ok: true as const, interactionId: interaction.id, status: nextStatus, body: rendered.body }
}

export interface SendCustomInput {
  agencyId: string
  leadId: string
  body: string
  propertyId?: string
}

export async function sendCustomMessageAction(input: SendCustomInput) {
  return sendMessageAction({
    agencyId: input.agencyId,
    leadId: input.leadId,
    template: "custom",
    customMessage: input.body,
    propertyId: input.propertyId,
  })
}
