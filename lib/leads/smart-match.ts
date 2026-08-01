/**
 * Smart Match — find properties in the agency's catalogue that best
 * match a lead's inferred budget (from the AI analysis) and preferred
 * areas.  Uses a deterministic scoring function so it works without
 * vector embeddings; a real deployment can plug pgvector / OpenAI
 * embeddings into the same interface.
 *
 * Scoring rubric (max 100):
 *   - budget overlap            : up to 60 points
 *   - preferred area match      : up to 30 points
 *   - property type match       : up to 10 points
 *   - active listing bonus      : +5 points
 */

import { createClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface SmartMatchLead {
  id: string
  budget_min: number | null
  budget_max: number | null
  preferred_areas: string[] | null
  property_type_interest: string | null
}

export interface SmartMatchResult {
  property: {
    id: string
    title: string
    description: string | null
    price: number
    property_type: string
    status: string
    address_line1: string | null
    suburb: string | null
    city: string | null
    province: string | null
    bedrooms: number | null
    bathrooms: number | null
    garages: number | null
    floor_area_sqm: number | null
    features: string[]
    property24_id: string | null
    privateproperty_id: string | null
    external_url: string | null
  }
  score: number
  reasons: string[]
}

const norm = (s: string) => s.trim().toLowerCase()

function areaMatchScore(
  preferred: string[] | null,
  suburb: string | null,
  city: string | null,
  province: string | null,
): { score: number; reasons: string[] } {
  if (!preferred || preferred.length === 0) {
    return { score: 0, reasons: [] }
  }
  const haystack = [suburb, city, province].filter((x): x is string => Boolean(x)).map(norm)
  for (const p of preferred) {
    const np = norm(p)
    if (haystack.some((h) => h === np)) {
      return { score: 30, reasons: [`In your preferred area: ${p}`] }
    }
    if (haystack.some((h) => h.includes(np) || np.includes(h))) {
      return { score: 18, reasons: [`Near preferred area: ${p}`] }
    }
  }
  return { score: 0, reasons: [] }
}

function budgetScore(
  budgetMin: number | null,
  budgetMax: number | null,
  price: number,
): { score: number; reasons: string[] } {
  if (budgetMin == null && budgetMax == null) {
    return { score: 30, reasons: [] } // no budget stated — neutral score
  }
  const lo = budgetMin ?? 0
  const hi = budgetMax ?? Number.POSITIVE_INFINITY

  // Overlap test: [lo, hi] ∩ [price * 0.9, price * 1.1]
  const propLow = price * 0.9
  const propHigh = price * 1.1
  const overlap = Math.max(0, Math.min(hi, propHigh) - Math.max(lo, propLow))

  if (overlap > 0) {
    // Score by how much overlap as a fraction of the lead's range
    const range = Math.max(1, hi - lo)
    const ratio = Math.min(1, overlap / range)
    const points = Math.round(30 + 30 * ratio) // 30..60
    return {
      score: points,
      reasons: [
        `R ${price.toLocaleString("en-ZA")} fits your R ${lo.toLocaleString("en-ZA")} – R ${hi.toLocaleString("en-ZA")} budget`,
      ],
    }
  }

  // No overlap — penalise by distance
  if (price < lo) {
    const gap = lo - price
    const ratio = Math.min(1, gap / Math.max(1, lo))
    return {
      score: Math.max(0, 30 - Math.round(30 * ratio)),
      reasons: [`Property is below your minimum budget`],
    }
  }
  // price > hi
  const gap = price - hi
  const ratio = Math.min(1, gap / Math.max(1, hi))
  return {
    score: Math.max(0, 30 - Math.round(30 * ratio)),
    reasons: [`Property exceeds your maximum budget`],
  }
}

function typeScore(
  leadType: string | null,
  propertyType: string,
): { score: number; reasons: string[] } {
  if (!leadType) return { score: 5, reasons: [] }
  if (norm(leadType) === norm(propertyType)) {
    return { score: 10, reasons: [`Matches your ${leadType} interest`] }
  }
  return { score: 0, reasons: [] }
}

/**
 * Find the best N properties for a given lead.  Loads every active
 * property in the lead's agency, scores each one, and returns the top
 * matches.
 */
export async function findSmartMatches(
  lead: SmartMatchLead,
  limit = 8,
): Promise<SmartMatchResult[]> {
  const supabase = makeServiceClient()

  // 1. Find the lead's agency_id (we need it to scope the property query).
  const { data: leadRow } = await supabase
    .from("leads")
    .select("agency_id")
    .eq("id", lead.id)
    .maybeSingle<{ agency_id: string }>()
  if (!leadRow) return []

  // 2. Load all "active" properties in the agency.
  const { data: properties } = await supabase
    .from("properties")
    .select(
      "id, title, description, price, property_type, status, address_line1, suburb, city, province, bedrooms, bathrooms, garages, floor_area_sqm, features, property24_id, privateproperty_id, external_url",
    )
    .eq("agency_id", leadRow.agency_id)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(50)

  if (!properties || properties.length === 0) return []

  // 3. Score every property.
  const scored: SmartMatchResult[] = []
  for (const p of properties) {
    const prop = p as unknown as SmartMatchResult["property"]
    const reasons: string[] = []
    let score = 0

    const a = areaMatchScore(lead.preferred_areas, prop.suburb, prop.city, prop.province)
    score += a.score
    reasons.push(...a.reasons)

    const b = budgetScore(lead.budget_min, lead.budget_max, prop.price)
    score += b.score
    reasons.push(...b.reasons)

    const t = typeScore(lead.property_type_interest, prop.property_type)
    score += t.score
    reasons.push(...t.reasons)

    if (prop.status === "active") score += 5

    scored.push({ property: prop, score, reasons })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit)
}

/**
 * Build a pre-formatted WhatsApp message body for a lead + property pair.
 * Includes the property address + portal link so the lead can tap through.
 */
export function buildWhatsAppMessage(args: {
  leadName: string
  property: SmartMatchResult["property"]
  agencyName: string
}) {
  const firstName = args.leadName.split(" ")[0] || "there"
  const address =
    [args.property.address_line1, args.property.suburb, args.property.city]
      .filter(Boolean)
      .join(", ") || "this property"
  const link =
    args.property.external_url ||
    (args.property.property24_id
      ? `https://www.property24.com/listing/${args.property.property24_id}`
      : args.property.privateproperty_id
        ? `https://www.privateproperty.co.za/listing/${args.property.privateproperty_id}`
        : "")
  const lines = [
    `Hi ${firstName}! 👋`,
    ``,
    `We have a property that matches what you're looking for:`,
    ``,
    `🏠 ${args.property.title}`,
    `📍 ${address}`,
    `💰 R ${args.property.price.toLocaleString("en-ZA")}`,
  ]
  if (args.property.bedrooms || args.property.bathrooms) {
    const parts: string[] = []
    if (args.property.bedrooms) parts.push(`${args.property.bedrooms} bed`)
    if (args.property.bathrooms) parts.push(`${args.property.bathrooms} bath`)
    if (parts.length) lines.push(`🛏️ ${parts.join(" • ")}`)
  }
  if (link) {
    lines.push(``)
    lines.push(`View it here: ${link}`)
  }
  lines.push(``)
  lines.push(`Reply to this message and I'll send you more details or arrange a viewing.`)
  lines.push(``)
  lines.push(`— ${args.agencyName}`)
  return lines.join("\n")
}

/** Build a `wa.me` deep link that opens WhatsApp with the message pre-filled. */
export function buildWhatsAppLink(phone: string, message: string): string {
  // Strip non-digits and ensure SA-friendly format
  const digits = phone.replace(/\D/g, "")
  const enc = encodeURIComponent(message)
  return `https://wa.me/${digits}?text=${enc}`
}
