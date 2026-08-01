/**
 * POST /api/webhooks/leads
 *
 * Webhook receiver for property portal leads.  Supports two payload formats:
 *
 *   1. **Property24** — JSON body with shape:
 *      {
 *        "Reference":  "P24-12345",
 *        "Name":       "Jane Doe",
 *        "Email":      "jane@example.com",
 *        "Mobile":     "+27821234567",
 *        "Message":    "I'd like to view this property",
 *        "ListingID":  "T12345",
 *        "Source":     "Property24"
 *      }
 *
 *   2. **PrivateProperty** — JSON (PP also supports XML; if the
 *      Content-Type is `application/xml` the body is parsed as XML):
 *      {
 *        "ref":        "PP-987",
 *        "name":       "John Smith",
 *        "email":      "john@example.com",
 *        "phone":      "+27829876543",
 *        "message":    "Is this still available?",
 *        "listing_id": "T54321",
 *        "source":     "PrivateProperty"
 *      }
 *
 *      XML equivalent:
 *      <lead>
 *        <ref>PP-987</ref>
 *        <name>John Smith</name>
 *        <email>john@example.com</email>
 *        <phone>+27829876543</phone>
 *        <message>Is this still available?</message>
 *        <listingId>T54321</listingId>
 *        <source>PrivateProperty</source>
 *      </lead>
 *
 * The endpoint authenticates the agency using a per-agency shared secret
 * supplied in the `X-CRMprop-Webhook-Secret` header.  It then:
 *   1. Maps the payload to our internal Lead shape.
 *   2. Looks up the property by `property24_id` / `privateproperty_id` /
 *      external URL.  The matched property's agency_id is the agency the
 *      lead belongs to.
 *   3. Inserts a `Lead` row scoped to that agency.
 *   4. Inserts an `Interaction` row of type `system` logging the inbound
 *      webhook call.
 *   5. Emits a `lead.created` event via the in-process event bus so the
 *      AI response system (or any other subscriber) can pick it up.
 *
 * Responses:
 *   200 — { ok: true, leadId: "..." }
 *   400 — bad payload
 *   401 — missing or invalid webhook secret
 *   404 — no matching property in the agency's catalog
 *   500 — server / database error
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@supabase/supabase-js"
import { emitEvent } from "@/lib/events"
import { logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const RawLeadPayload = z
  .object({
    name: z.string().min(1).optional(),
    full_name: z.string().min(1).optional(),
    Name: z.string().min(1).optional(),
    FullName: z.string().min(1).optional(),
    email: z.string().email().optional(),
    Email: z.string().email().optional(),
    phone: z.string().optional(),
    Phone: z.string().optional(),
    Mobile: z.string().optional(),
    mobile: z.string().optional(),
    whatsapp: z.string().optional(),
    message: z.string().optional(),
    Message: z.string().optional(),
    notes: z.string().optional(),
    listing_id: z.string().optional(),
    ListingID: z.string().optional(),
    listingId: z.string().optional(),
    property_id: z.string().optional(),
    propertyId: z.string().optional(),
    external_url: z.string().url().optional(),
    url: z.string().url().optional(),
    source: z.string().optional(),
    Source: z.string().optional(),
    ref: z.string().optional(),
    Reference: z.string().optional(),
  })
  .passthrough()

type RawLead = z.infer<typeof RawLeadPayload>

type AgencyRow = {
  id: string
  name: string
  webhook_secret: string | null
}

type PropertyRow = {
  id: string
  agency_id: string
  title: string
  price: number
  property24_id: string | null
  privateproperty_id: string | null
  external_url: string | null
}

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars",
    )
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function parseXmlToObject(xml: string): Record<string, string> {
  const out: Record<string, string> = {}
  const cleaned = xml
    .replace(/<\?xml[^?]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim()
  const re = /<([A-Za-z0-9_-]+)[^>]*>([\s\S]*?)<\/\1>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(cleaned)) !== null) {
    const [, tag, rawValue] = m
    const value = rawValue.replace(/<[^>]+>/g, "").trim()
    if (value) out[tag] = value
  }
  return out
}

function pick<T>(...candidates: Array<T | undefined | null>): T | undefined {
  for (const c of candidates) {
    if (c !== undefined && c !== null && c !== "") return c
  }
  return undefined
}

function normaliseSource(
  raw: string | undefined,
): "property24" | "privateproperty" | "other" {
  if (!raw) return "other"
  const s = raw.toLowerCase().replace(/[^a-z0-9]/g, "")
  if (s.includes("property24") || s === "p24") return "property24"
  if (s.includes("privateproperty") || s === "pp") return "privateproperty"
  return "other"
}

async function findProperty(
  supabase: ReturnType<typeof makeServiceClient>,
  payload: RawLead,
): Promise<PropertyRow | null> {
  const p24Id = pick(
    payload.listing_id,
    payload.ListingID,
    payload.listingId,
    payload.property_id,
    payload.propertyId,
  )
  const externalUrl = pick(payload.external_url, payload.url)

  if (p24Id) {
    const { data } = await supabase
      .from("properties")
      .select("id, agency_id, title, price, property24_id, privateproperty_id, external_url")
      .eq("property24_id", p24Id)
      .maybeSingle<PropertyRow>()
    if (data) return data
  }

  if (p24Id) {
    const { data } = await supabase
      .from("properties")
      .select("id, agency_id, title, price, property24_id, privateproperty_id, external_url")
      .eq("privateproperty_id", p24Id)
      .maybeSingle<PropertyRow>()
    if (data) return data
  }

  if (externalUrl) {
    const { data } = await supabase
      .from("properties")
      .select("id, agency_id, title, price, property24_id, privateproperty_id, external_url")
      .eq("external_url", externalUrl)
      .maybeSingle<PropertyRow>()
    if (data) return data
  }

  return null
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now()
  const requestId =
    req.headers.get("x-request-id") ??
    `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

  try {
    // 1. Authenticate the agency.
    const providedSecret = req.headers.get("x-crmprop-webhook-secret")
    if (!providedSecret) {
      logger.warn({ requestId }, "webhook: missing secret header")
      return NextResponse.json(
        { ok: false, error: "Missing X-CRMprop-Webhook-Secret header" },
        { status: 401 },
      )
    }

    const agencyId = req.headers.get("x-crmprop-agency-id")
    if (!agencyId) {
      logger.warn({ requestId }, "webhook: missing agency id header")
      return NextResponse.json(
        { ok: false, error: "Missing X-CRMprop-Agency-Id header" },
        { status: 401 },
      )
    }

    const supabase = makeServiceClient()
    const { data: agencyData, error: agencyError } = await supabase
      .from("agencies")
      .select("id, name, webhook_secret")
      .eq("id", agencyId)
      .maybeSingle<AgencyRow>()

    if (agencyError) {
      logger.error({ requestId, agencyId, err: agencyError }, "webhook: agency lookup failed")
      return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 })
    }
    const agency = agencyData
    if (!agency) {
      logger.warn({ requestId, agencyId }, "webhook: agency not found")
      return NextResponse.json({ ok: false, error: "Unknown agency" }, { status: 401 })
    }
    if (!agency.webhook_secret || agency.webhook_secret !== providedSecret) {
      logger.warn({ requestId, agencyId }, "webhook: invalid secret")
      return NextResponse.json({ ok: false, error: "Invalid webhook secret" }, { status: 401 })
    }

    // 2. Read & parse the body.
    const contentType = req.headers.get("content-type") ?? ""
    let rawBody: string
    try {
      rawBody = await req.text()
    } catch (e) {
      logger.error({ requestId, err: e }, "webhook: could not read body")
      return NextResponse.json({ ok: false, error: "Empty or unreadable body" }, { status: 400 })
    }

    let raw: RawLead
    try {
      if (contentType.includes("xml")) {
        const obj = parseXmlToObject(rawBody)
        raw = RawLeadPayload.parse(obj)
      } else {
        const json = JSON.parse(rawBody)
        raw = RawLeadPayload.parse(json)
      }
    } catch (e) {
      logger.warn(
        { requestId, err: e, contentType, rawBody: rawBody.slice(0, 500) },
        "webhook: bad payload",
      )
      return NextResponse.json(
        { ok: false, error: "Could not parse body as JSON or XML" },
        { status: 400 },
      )
    }

    // 3. Normalise.
    const fullName = pick(raw.name, raw.Name, raw.full_name, raw.FullName) ?? "Unknown lead"
    const email = pick(raw.email, raw.Email) ?? null
    const phone = pick(raw.phone, raw.Phone, raw.Mobile, raw.mobile) ?? null
    const whatsapp =
      pick(raw.whatsapp) ??
      (phone && /^\+?27\d{9}$/.test(phone.replace(/\s/g, "")) ? phone : null)
    const message = pick(raw.message, raw.Message, raw.notes) ?? null
    const source = normaliseSource(pick(raw.source, raw.Source))

    // 4. Find the property.
    const property = await findProperty(supabase, raw)
    if (!property) {
      logger.warn({ requestId, agencyId, raw, source }, "webhook: no matching property")
      return NextResponse.json(
        {
          ok: false,
          error:
            "No property in this agency's catalogue matches the listing id / url. " +
            "Add the listing to the Properties page first, then re-send.",
        },
        { status: 404 },
      )
    }

    // 5. Insert the Lead.
    const { data: leadData, error: leadError } = await supabase
      .from("leads")
      .insert({
        agency_id: agency.id,
        full_name: fullName,
        email,
        phone,
        whatsapp_number: whatsapp,
        source,
        status: "new",
        notes: message,
        popia_consent_status: "not_requested",
        fica_status: "not_required",
      } as never)
      .select("id, full_name, status, source, created_at")
      .single<{ id: string; full_name: string; status: string; source: string; created_at: string }>()

    if (leadError || !leadData) {
      logger.error({ requestId, err: leadError }, "webhook: failed to insert lead")
      return NextResponse.json(
        { ok: false, error: leadError?.message ?? "Failed to insert lead" },
        { status: 500 },
      )
    }
    const lead = leadData

    // 6. Log the inbound interaction.
    await supabase.from("interactions").insert({
      agency_id: agency.id,
      lead_id: lead.id,
      property_id: property.id,
      channel: "system",
      direction: "inbound",
      subject: `New ${source} lead for ${property.title}`,
      body: message,
      from_address: email,
      to_address: phone,
      external_id: pick(raw.ref, raw.Reference) ?? null,
      metadata: {
        request_id: requestId,
        source,
        matched_property_id: property.id,
        raw_payload: raw,
      },
    } as never)

    // 7. Emit a `lead.created` event.
    await emitEvent("lead.created", {
      requestId,
      agencyId: agency.id,
      leadId: lead.id,
      propertyId: property.id,
      source,
      lead,
      property: {
        id: property.id,
        title: property.title,
        price: property.price,
      },
    })

    logger.info(
      {
        requestId,
        agencyId: agency.id,
        leadId: lead.id,
        propertyId: property.id,
        source,
        elapsedMs: Date.now() - startedAt,
      },
      "webhook: lead created",
    )

    return NextResponse.json(
      { ok: true, leadId: lead.id, propertyId: property.id },
      { status: 200 },
    )
  } catch (err) {
    logger.error({ err, requestId }, "webhook: unhandled error")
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
        "POST a lead payload here with X-CRMprop-Webhook-Secret and X-CRMprop-Agency-Id headers. " +
        "See app/api/webhooks/leads/route.ts for the expected schema.",
    },
    { status: 200 },
  )
}
