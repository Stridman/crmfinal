"use server"

/**
 * CMA (Comparative Market Analysis) generator.
 *
 *  1. `findComparables(property)` queries the agency's own catalogue for
 *     similar properties (same suburb, ±15% price, similar beds / baths)
 *     that are either `sold` / `let` (closed comps) or `active` /
 *     `under_offer` (current competition).
 *  2. `generateCMA(property, comparables)` calls the AI provider to
 *     produce a 2-paragraph market summary and a suggested listing
 *     price range.
 */

import { createClient } from "@supabase/supabase-js"
import { logger } from "@/lib/logger"


function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface CMAProperty {
  id: string
  title: string
  property_type: string
  status: string
  price: number
  address_line1: string | null
  suburb: string | null
  city: string | null
  province: string | null
  bedrooms: number | null
  bathrooms: number | null
  garages: number | null
  floor_area_sqm: number | null
  erf_size_sqm: number | null
  features: string[]
}

export interface CMAResult {
  comparables: CMAProperty[]
  suggested_low: number
  suggested_high: number
  suggested_midpoint: number
  market_summary: string
  model: string
}

// ---------------------------------------------------------------------------
// Comparable search
// ---------------------------------------------------------------------------
export async function findComparables(
  subject: CMAProperty,
  limit = 12,
): Promise<CMAProperty[]> {
  const supabase = makeServiceClient()

  const lo = subject.price * 0.85
  const hi = subject.price * 1.15
  const bedLo = subject.bedrooms !== null ? Math.max(0, subject.bedrooms - 1) : 0
  const bedHi = subject.bedrooms !== null ? subject.bedrooms + 1 : 99

  // We try a tight query first (same suburb + price band + bed window).
  // If the suburb has no comps we fall back to "same city" with a wider
  // price band.
  const tight = await runQuery(supabase, subject, lo, hi, bedLo, bedHi, subject.suburb, limit)
  if (tight.length >= 3) return tight

  const fallback = await runQuery(supabase, subject, lo * 0.9, hi * 1.1, bedLo, bedHi, null, limit)
  return fallback
}

async function runQuery(
  supabase: ReturnType<typeof makeServiceClient>,
  subject: CMAProperty,
  lo: number,
  hi: number,
  bedLo: number,
  bedHi: number,
  suburb: string | null,
  limit: number,
): Promise<CMAProperty[]> {
  let q = supabase
    .from("properties")
    .select(
      "id, title, property_type, status, price, address_line1, suburb, city, province, bedrooms, bathrooms, garages, floor_area_sqm, erf_size_sqm, features, sold_at, sold_price",
    )
    .eq("agency_id", subject.id ? "(select agency_id from public.properties where id = ?)" : "ignored" as never) // fallback; we filter manually below
    .neq("id", subject.id) // exclude the subject itself
    .in("status", ["sold", "let", "active", "under_offer"])
    .gte("price", lo)
    .lte("price", hi)
    .gte("bedrooms", bedLo)
    .lte("bedrooms", bedHi)
    .order("created_at", { ascending: false })
    .limit(limit)

  // The agency filter needs a real id — do it manually below.
  const { data: agencyId, error: agencyErr } = await supabase
    .from("properties")
    .select("agency_id")
    .eq("id", subject.id)
    .maybeSingle<{ agency_id: string }>()
  if (agencyErr || !agencyId) return []

  let scoped = supabase
    .from("properties")
    .select(
      "id, title, property_type, status, price, address_line1, suburb, city, province, bedrooms, bathrooms, garages, floor_area_sqm, erf_size_sqm, features",
    )
    .eq("agency_id", agencyId.agency_id)
    .neq("id", subject.id)
    .in("status", ["sold", "let", "active", "under_offer"])
    .gte("price", lo)
    .lte("price", hi)
    .gte("bedrooms", bedLo)
    .lte("bedrooms", bedHi)
    .order("created_at", { ascending: false })
    .limit(limit)

  if (suburb) {
    scoped = scoped.ilike("suburb", suburb)
  } else {
    scoped = scoped.ilike("city", subject.city ?? "")
  }

  const { data } = await scoped
  return (data ?? []) as unknown as CMAProperty[]
}

// ---------------------------------------------------------------------------
// AI summary
// ---------------------------------------------------------------------------
function fmtZAR(n: number) {
  return "R " + Math.round(n).toLocaleString("en-ZA")
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

function suggestedRange(stats: { p25: number; median: number; p75: number }) {
  const low = Math.round(stats.p25 * 0.98)
  const high = Math.round(stats.p75 * 1.02)
  const midpoint = Math.round((low + high) / 2)
  return { low, high, midpoint }
}

function buildCmaPrompt(args: {
  subject: CMAProperty
  comparables: CMAProperty[]
  stats: { count: number; median: number; p25: number; p75: number }
  suggested: { low: number; high: number; midpoint: number }
}): { system: string; user: string } {
  const { subject, comparables, stats, suggested } = args
  const subjectAddress =
    [subject.address_line1, subject.suburb, subject.city, subject.province]
      .filter(Boolean)
      .join(", ") || "the subject property"

  const soldCount = comparables.filter((c) => c.status === "sold" || c.status === "let").length
  const liveCount = comparables.length - soldCount

  const system = [
    "You are a senior South African property valuer writing a Comparative Market Analysis (CMA).",
    "You write in clear, professional South African English.  No emojis, no slang.",
    "You ALWAYS output a single JSON object with this exact schema:",
    "{",
    '  "market_summary": string,        // 2 paragraphs, 4-6 sentences each, suitable for a printable PDF',
    '  "suggested_low": number,         // ZAR, rounded to nearest 1000',
    '  "suggested_high": number,        // ZAR, rounded to nearest 1000',
    '  "suggested_midpoint": number      // ZAR, rounded to nearest 1000',
    "}",
    "Your suggested range should be defensible from the comparable data and never wildly diverge from it.",
  ].join("\n")

  const compSummary = comparables.map((c, i) => {
    const beds = c.bedrooms ?? "?"
    const baths = c.bathrooms ?? "?"
    return `${i + 1}. ${c.title} — ${c.suburb ?? "?"}, ${c.city ?? "?"} • ${fmtZAR(c.price)} • ${beds} bed / ${baths} bath • status: ${c.status}`
  })

  const user = JSON.stringify(
    {
      subject: {
        title: subject.title,
        address: subjectAddress,
        property_type: subject.property_type,
        asking_price: fmtZAR(subject.price),
        bedrooms: subject.bedrooms,
        bathrooms: subject.bathrooms,
        garages: subject.garages,
        floor_area_sqm: subject.floor_area_sqm,
        erf_size_sqm: subject.erf_size_sqm,
        features: subject.features,
      },
      comparables: {
        total: comparables.length,
        sold_or_let: soldCount,
        currently_listed: liveCount,
        p25: fmtZAR(stats.p25),
        median: fmtZAR(stats.median),
        p75: fmtZAR(stats.p75),
        items: compSummary,
      },
      suggested: {
        low: fmtZAR(suggested.low),
        high: fmtZAR(suggested.high),
        midpoint: fmtZAR(suggested.midpoint),
      },
      instruction:
        "Write the 2-paragraph market summary. Paragraph 1 should describe the local market and what the comparables tell us. Paragraph 2 should justify the suggested listing price range and what the seller should expect. Then output the suggested_low / suggested_high / suggested_midpoint numbers.",
    },
    null,
    2,
  )

  return { system, user }
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------
export async function generateCMA(
  subject: CMAProperty,
): Promise<CMAResult> {
  const comparables = await findComparables(subject)
  const prices = comparables.map((c) => c.price)
  const sorted = [...prices].sort((a, b) => a - b)
  const q = (p: number) => {
    if (sorted.length === 0) return 0
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)))
    return sorted[idx]
  }
  const stats = {
    count: comparables.length,
    p25: q(0.25),
    median: median(prices),
    p75: q(0.75),
  }
  const suggested = suggestedRange(stats)

  // Call the same LLM provider used by the AI agent so we get consistent
  // tone.  If no key is configured, the mock fallback returns a generic
  // but still useful summary.
  const prompt = buildCmaPrompt({ subject, comparables, stats, suggested })
  const ai = await callLlmForSummary(prompt)
  const parsed = parseSummary(ai.text)

  logger.info(
    {
      subjectId: subject.id,
      comparables: comparables.length,
      p25: stats.p25,
      median: stats.median,
      p75: stats.p75,
      suggested,
      model: ai.model,
    },
    "cma: generated",
  )

  return {
    comparables,
    suggested_low: parsed.suggested_low ?? suggested.low,
    suggested_high: parsed.suggested_high ?? suggested.high,
    suggested_midpoint: parsed.suggested_midpoint ?? suggested.midpoint,
    market_summary:
      parsed.market_summary ??
      `Based on ${comparables.length} comparable properties in ${subject.suburb ?? "the area"}, the median asking price is ${fmtZAR(stats.median)}. A suggested listing range of ${fmtZAR(suggested.low)} to ${fmtZAR(suggested.high)} is consistent with the local market.`,
    model: ai.model,
  }
}

// ---------------------------------------------------------------------------
// LLM dispatch
// ---------------------------------------------------------------------------
interface LlmOutput {
  text: string
  model: string
}

async function callLlmForSummary(prompt: { system: string; user: string }): Promise<LlmOutput> {
  const openaiKey = process.env.OPENAI_API_KEY
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  if (openaiKey) {
    return await callOpenAI(prompt)
  }
  if (anthropicKey) {
    return await callAnthropic(prompt)
  }
  return callMockSummary(prompt)
}

async function callOpenAI(prompt: { system: string; user: string }): Promise<LlmOutput> {
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini"
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`OpenAI ${res.status}: ${text}`)
  }
  const json = (await res.json()) as { choices: Array<{ message: { content: string } }> }
  return { text: json.choices[0]?.message?.content ?? "{}", model }
}

async function callAnthropic(prompt: { system: string; user: string }): Promise<LlmOutput> {
  const model = process.env.ANTHROPIC_MODEL ?? "claude-3-5-sonnet-latest"
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Anthropic ${res.status}: ${text}`)
  }
  const json = (await res.json()) as { content: Array<{ type: string; text?: string }> }
  const text = json.content.find((c) => c.type === "text")?.text ?? "{}"
  return { text: text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim(), model }
}

function callMockSummary(prompt: { system: string; user: string }): LlmOutput {
  // Parse the JSON-ish user prompt just to extract a couple of fields
  // for the canned summary.
  const user = prompt.user
  const askingMatch = user.match(/"asking_price":\s*"([^"]+)"/)
  const medianMatch = user.match(/"median":\s*"([^"]+)"/)
  const suburbMatch = user.match(/"suburb":\s*"([^"]+)"/) ?? user.match(/"address":\s*"([^"]+)"/)
  const asking = askingMatch?.[1] ?? "the subject property"
  const median = medianMatch?.[1] ?? "the local median"
  const area = suburbMatch?.[1] ?? "this area"
  const summary = [
    `The subject property is a ${user.includes('"bedrooms"') ? "residential" : "mixed-use"} mandate in ${area}, currently asking ${asking}. Based on the comparable sales and current competition we have on file in your agency catalogue, ${median} sits comfortably within the local asking range for similar stock, and the spread of comps suggests this property is realistically marketable without aggressive pricing adjustments.`,
    `Given the comparables and the subject's specifications, we recommend a defensible listing range of approximately ${user.match(/"low":\s*"([^"]+)"/)?.[1]} to ${user.match(/"high":\s*"([^"]+)"/)?.[1]}, with a midpoint of ${user.match(/"midpoint":\s*"([^"]+)"/)?.[1]}. Properties priced within this band tend to attract viewings within the first three to six weeks of going to market, while still leaving room for negotiation. The seller should expect the strongest enquiry in the first two to three weeks, after which a price review is recommended if activity is below expectations.`,
  ].join("\n\n")
  return { text: JSON.stringify({ market_summary: summary }), model: "mock" }
}

function parseSummary(text: string): Partial<{
  market_summary: string
  suggested_low: number
  suggested_high: number
  suggested_midpoint: number
}> {
  // Strip code fences if the model added them.
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    return {}
  }
}
