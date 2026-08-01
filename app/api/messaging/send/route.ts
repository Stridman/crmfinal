/**
 * POST /api/messaging/send
 *
 * Simulated WhatsApp Business API endpoint.  In production this would
 * call `https://graph.facebook.com/v18.0/<phone-id>/messages` with a
 * pre-approved template; here we just render the template, log an
 * Interaction, and (if needed) update the lead's status.
 *
 * Headers (same auth pattern as the portal webhook):
 *   X-CRMprop-Agency-Id : uuid of the agency sending
 *   X-CRMprop-Webhook-Secret : shared secret stored on agencies.webhook_secret
 *
 * Body (JSON):
 *   {
 *     "leadId":     "uuid",
 *     "template":   "portal_response" | "viewing_reminder" | "property_match" | "custom",
 *     "propertyIds": ["uuid", ...]  // optional, for context
 *     "customMessage": "..."         // only when template === "custom"
 *     "viewing":     { "when": ISO, "where": "..." }  // only when template === "viewing_reminder"
 *   }
 *
 * Response:
 *   200 — { ok: true, message: "Sent", interactionId: "..." }
 *   400 — bad payload
 *   401 — missing or invalid webhook secret
 *   404 — unknown lead or agency
 *   500 — server / database error
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@supabase/supabase-js"
import {
  renderTemplate,
  statusForTemplate,
  type MessageTemplateType,
} from "@/lib/messaging/templates"
import { logger } from "@/lib/logger"
import { updateLeadStatus } from "@/lib/leads/actions"
import type { Database } from "@/lib/database.types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PayloadSchema = z.object({
  leadId: z.string().uuid(),
  template: z.enum(["portal_response", "viewing_reminder", "property_match", "custom"]),
  propertyIds: z.array(z.string().uuid()).optional(),
  customMessage: z.string().optional(),
  viewing: z
    .object({ when: z.string().min(1), where: z.string().min(1) })
    .optional(),
  propertyId: z.string().uuid().optional(), // convenience for single-match
})

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

type AgencyRow = { id: string; name: string; webhook_secret: string | null; contact_email: string | null }
type LeadRow = {
  id: string
  agency_id: string
  full_name: string
  phone: string | null
  whatsapp_number: string | null
  email: string | null
  status: string
}
type PropertyRow = {
  id: string
  title: string
  address_line1: string | null
  suburb: string | null
  city: string | null
  province: string | null
  price: number
  external_url: string | null
}

function buildAddress(p: PropertyRow): string {
  return [p.address_line1, p.suburb, p.city, p.province]
    .filter(Boolean)
    .join(", ")
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now()
  const requestId =
    req.headers.get("x-request-id") ??
    `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

  try {
    // 1. Authenticate.
    const providedSecret = req.headers.get("x-crmprop-webhook-secret")
    if (!providedSecret) {
      return NextResponse.json(
        { ok: false, error: "Missing X-CRMprop-Webhook-Secret header" },
        { status: 401 },
      )
    }
    const agencyId = req.headers.get("x-crmprop-agency-id")
    if (!agencyId) {
      return NextResponse.json(
        { ok: false, error: "Missing X-CRMprop-Agency-Id header" },
        { status: 401 },
      )
    }

    const supabase = makeServiceClient()
    const { data: agencyData, error: agencyErr } = await supabase
      .from("agencies")
      .select("id, name, webhook_secret, contact_email")
      .eq("id", agencyId)
      .maybeSingle<AgencyRow>()
    if (agencyErr || !agencyData) {
      return NextResponse.json({ ok: false, error: "Unknown agency" }, { status: 401 })
    }
    if (!agencyData.webhook_secret || agencyData.webhook_secret !== providedSecret) {
      return NextResponse.json({ ok: false, error: "Invalid webhook secret" }, { status: 401 })
    }

    // 2. Parse body.
    let raw: z.infer<typeof PayloadSchema>
    try {
      const json = await req.json()
      raw = PayloadSchema.parse(json)
    } catch (e) {
      logger.warn({ requestId, err: e }, "messaging: bad payload")
      return NextResponse.json(
        { ok: false, error: "Could not parse body — see schema" },
        { status: 400 },
      )
    }

    // 3. Load the lead.
    const { data: leadData, error: leadErr } = await supabase
      .from("leads")
      .select("id, agency_id, full_name, phone, whatsapp_number, email, status")
      .eq("id", raw.leadId)
      .maybeSingle<LeadRow>()
    if (leadErr || !leadData) {
      return NextResponse.json({ ok: false, error: "Lead not found" }, { status: 404 })
    }
    if (leadData.agency_id !== agencyId) {
      return NextResponse.json({ ok: false, error: "Lead not found" }, { status: 404 })
    }

    // 4. Optionally load the property context.
    let property: PropertyRow | undefined
    const pid = raw.propertyId ?? raw.propertyIds?.[0]
    if (pid) {
      const { data: propData } = await supabase
        .from("properties")
        .select(
          "id, title, address_line1, suburb, city, province, price, external_url",
        )
        .eq("id", pid)
        .maybeSingle<PropertyRow>()
      if (propData) property = propData
    }

    // 5. Render the template.
    const template = raw.template as MessageTemplateType
    const rendered = renderTemplate(template, {
      lead: {
        full_name: leadData.full_name,
        phone: leadData.phone,
        whatsapp_number: leadData.whatsapp_number,
        email: leadData.email,
      },
      agency: { name: agencyData.name },
      property: property
        ? {
            id: property.id,
            title: property.title,
            address: buildAddress(property),
            price: property.price,
            url: property.external_url ?? undefined,
          }
        : undefined,
      viewing: raw.viewing,
      customMessage: raw.customMessage,
      propertyIds: raw.propertyIds,
    })

    // 6. Log the interaction.
    const { data: interaction, error: intErr } = await supabase
      .from("interactions")
      .insert({
        agency_id: agencyId,
        lead_id: leadData.id,
        property_id: property?.id ?? null,
        channel: "whatsapp",
        direction: "outbound",
        subject: rendered.subject,
        body: rendered.body,
        external_id: `wa_${crypto.randomUUID()}`,
        metadata: {
          request_id: requestId,
          template,
          simulated: true,
          property_ids: raw.propertyIds ?? (raw.propertyId ? [raw.propertyId] : []),
          to: leadData.whatsapp_number ?? leadData.phone ?? null,
        },
      } as never)
      .select("id")
      .single<{ id: string }>()

    if (intErr || !interaction) {
      logger.error({ err: intErr, requestId }, "messaging: interaction insert failed")
      return NextResponse.json(
        { ok: false, error: intErr?.message ?? "Failed to log interaction" },
        { status: 500 },
      )
    }

    // 7. Optionally update the lead's status to the matching pipeline stage.
    const nextStatus = statusForTemplate(template)
    if (nextStatus && nextStatus !== leadData.status) {
      await updateLeadStatus(leadData.id, nextStatus as never)
    }

    logger.info(
      {
        requestId,
        leadId: leadData.id,
        template,
        interactionId: interaction.id,
        elapsedMs: Date.now() - startedAt,
      },
      "messaging: sent",
    )

    return NextResponse.json(
      {
        ok: true,
        message: "Sent",
        interactionId: interaction.id,
        template,
        status: nextStatus,
        body: rendered.body,
        subject: rendered.subject,
        to: leadData.whatsapp_number ?? leadData.phone ?? null,
        model: "simulated",
      },
      { status: 200 },
    )
  } catch (err) {
    logger.error({ err, requestId }, "messaging: unhandled error")
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 },
    )
  }
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      message:
        "POST a lead-id + template to this endpoint. See app/api/messaging/send/route.ts for the schema.",
    },
    { status: 200 },
  )
}
