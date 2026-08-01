/**
 * AI provider abstraction for the lead-response agent.
 *
 * Two providers are supported:
 *   - `openai`  (default) — uses gpt-4o-mini.  Set OPENAI_API_KEY.
 *   - `anthropic`           — uses claude-3-5-sonnet-latest.  Set ANTHROPIC_API_KEY.
 *
 * The active provider is controlled by the AI_PROVIDER env var.
 *
 * The agent performs three things, all in one LLM call, with structured
 * JSON output:
 *   1. Extract intent, timeline, and specific needs from the lead's
 *      inquiry message.
 *   2. Score the lead as Hot / Warm / Cold.
 *   3. Draft a personalised first response (subject + body) referencing
 *      the property by address.
 *
 * If no API key is configured, `analyzeAndDraftLead()` returns a
 * deterministic placeholder result so the rest of the pipeline still
 * works in development without burning real tokens.
 */

import { logger } from "@/lib/logger"

export type LeadScore = "hot" | "warm" | "cold"

export interface LeadAnalysis {
  /** What the lead actually wants to do (buy, rent, sell, view, browse…) */
  intent: string
  /** When they want to do it (asap, 1-3 months, just browsing…) */
  timeline: string
  /** Concrete, specific requirements they mentioned (bedrooms, pool, pet friendly…) */
  specific_needs: string
  /** Hot / Warm / Cold — the priority bucket the agent will live in */
  score: LeadScore
  /** Short rationale for the score (so the agent can see *why* AI scored it this way) */
  score_reason: string
  /** Personalised email / WhatsApp subject line */
  draft_subject: string
  /** Personalised email / WhatsApp body referencing the property address */
  draft_body: string
  /** Which model produced the analysis, for audit / debugging */
  model: string
}

export interface LeadAnalysisInput {
  lead: {
    full_name: string
    email: string | null
    phone: string | null
    message: string | null
    source: string
    budget_min: number | null
    budget_max: number | null
    preferred_areas: string[] | null
  }
  property: {
    title: string
    address: string
    price: number
    bedrooms: number | null
    bathrooms: number | null
    suburbs: string | null
    city: string | null
    province: string | null
  }
  agent?: {
    full_name: string
    email: string | null
  }
}

// ---------------------------------------------------------------------------
// Provider selection
// ---------------------------------------------------------------------------
type Provider = "openai" | "anthropic" | "mock"

function getProvider(): Provider {
  if (!process.env.OPENAI_API_KEY && !process.env.ANTHROPIC_API_KEY) return "mock"
  const pref = (process.env.AI_PROVIDER ?? "openai").toLowerCase()
  if (pref === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic"
  if (pref === "openai" && process.env.OPENAI_API_KEY) return "openai"
  // Fall back to whichever key we do have
  if (process.env.OPENAI_API_KEY) return "openai"
  if (process.env.ANTHROPIC_API_KEY) return "anthropic"
  return "mock"
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------
function buildPrompt(input: LeadAnalysisInput): { system: string; user: string } {
  const { lead, property, agent } = input
  const agentName = agent?.full_name ?? "the listing agent"
  const address = property.address || [property.suburbs, property.city, property.province].filter(Boolean).join(", ") || "the property"

  const system = [
    "You are a South African real-estate AI assistant working for a licensed agency.",
    "You analyse inbound leads from portals like Property24 and PrivateProperty, then draft the first response on behalf of the listing agent.",
    "You ALWAYS respond with a single JSON object that matches the schema below — no prose, no markdown fences.",
    `Schema:`,
    `{`,
    `  "intent": string,             // buy | rent | sell | viewing | browsing | other`,
    `  "timeline": string,           // asap | 1-3 months | 3-6 months | 6+ months | browsing`,
    `  "specific_needs": string,     // short free-text on what they explicitly need (bedrooms, pool, pet friendly, etc.)`,
    `  "score": "hot" | "warm" | "cold",`,
    `  "score_reason": string,       // one sentence explaining the score`,
    `  "draft_subject": string,      // email subject, <= 80 chars`,
    `  "draft_body": string          // 3-6 sentence WhatsApp-friendly reply, references the property address, asks one qualifying question, signs off as the agent`,
    `}`,
    `Scoring rules:`,
    `- HOT  : clear intent + concrete timeline ("I want to view this weekend").`,
    `- WARM : clear intent but vague timeline ("Interested, will contact soon").`,
    `- COLD : vague intent or no message at all ("Just browsing").`,
    `Tone: warm, professional, South African.  No slang.  No emojis unless the lead used them.`,
  ].join("\n")

  const user = JSON.stringify(
    {
      lead: {
        name: lead.full_name,
        email: lead.email,
        phone: lead.phone,
        message: lead.message,
        source: lead.source,
        budget_min_zar: lead.budget_min,
        budget_max_zar: lead.budget_max,
        preferred_areas: lead.preferred_areas,
      },
      property: {
        title: property.title,
        address,
        price_zar: property.price,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
      },
      agent: { name: agentName, email: agent?.email ?? null },
      instruction:
        "Analyse the lead, score it, and draft a personalised first reply from the agent. Output JSON only.",
    },
    null,
    2,
  )

  return { system, user }
}

// ---------------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------------
async function callOpenAI(prompt: { system: string; user: string }): Promise<LeadAnalysis> {
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini"
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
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
  const content = json.choices[0]?.message?.content ?? "{}"
  const parsed = JSON.parse(content) as Partial<LeadAnalysis>
  return normaliseAnalysis(parsed, model)
}

// ---------------------------------------------------------------------------
// Anthropic
// ---------------------------------------------------------------------------
async function callAnthropic(prompt: { system: string; user: string }): Promise<LeadAnalysis> {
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
      max_tokens: 800,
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
  // Claude occasionally wraps JSON in ``` fences — strip them
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim()
  const parsed = JSON.parse(cleaned) as Partial<LeadAnalysis>
  return normaliseAnalysis(parsed, model)
}

// ---------------------------------------------------------------------------
// Mock (no API key configured).  Used in dev / CI so the pipeline still works.
// ---------------------------------------------------------------------------
function callMock(input: LeadAnalysisInput): LeadAnalysis {
  const msg = (input.lead.message ?? "").toLowerCase()
  const hasUrgency = /(asap|this week|this weekend|urgent|immediately|now|view)/.test(msg)
  const hasIntent = /(buy|rent|purchase|invest|viewing|view)/.test(msg)
  const score: LeadScore =
    hasUrgency && hasIntent ? "hot" : hasIntent ? "warm" : "cold"
  return {
    intent: hasIntent ? (msg.includes("rent") ? "rent" : "buy") : "browsing",
    timeline: hasUrgency ? "asap" : "browsing",
    specific_needs: msg
      ? "Lead did not specify any concrete needs beyond the listed property."
      : "No inquiry message was provided.",
    score,
    score_reason:
      score === "hot"
        ? "Lead mentioned urgency and a clear intent to view or transact."
        : score === "warm"
          ? "Lead has clear intent but the timeline is not yet defined."
          : "Lead is still in the browsing phase; no concrete intent or timeline was expressed.",
    draft_subject: `Re: ${input.property.title} — your enquiry`,
    draft_body: [
      `Hi ${input.lead.full_name.split(" ")[0] || "there"},`,
      ``,
      `Thanks for your interest in ${input.property.title} (${input.property.address || "the property"}).  We'd love to help you take the next step.`,
      ``,
      `Could you let me know a little more about what you're looking for — a viewing this week, or are you still comparing options?  Happy to send through more details or arrange a time that works for you.`,
      ``,
      `Warm regards,\n${input.agent?.full_name ?? "The team"}`,
    ].join("\n"),
    model: "mock",
  }
}

// ---------------------------------------------------------------------------
// Normalise: clamp the score, fall back to safe defaults for missing fields
// ---------------------------------------------------------------------------
function normaliseAnalysis(input: Partial<LeadAnalysis>, model: string): LeadAnalysis {
  const score: LeadScore =
    input.score === "hot" || input.score === "warm" || input.score === "cold"
      ? input.score
      : "cold"
  return {
    intent: (input.intent ?? "browsing").slice(0, 80),
    timeline: (input.timeline ?? "browsing").slice(0, 80),
    specific_needs: (input.specific_needs ?? "").slice(0, 1000),
    score,
    score_reason: (input.score_reason ?? "").slice(0, 500),
    draft_subject: (input.draft_subject ?? "Re: your enquiry").slice(0, 200),
    draft_body: (input.draft_body ?? "").slice(0, 4000),
    model,
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
export async function analyzeAndDraftLead(input: LeadAnalysisInput): Promise<LeadAnalysis> {
  const prompt = buildPrompt(input)
  const provider = getProvider()
  const startedAt = Date.now()
  try {
    let result: LeadAnalysis
    if (provider === "openai") {
      result = await callOpenAI(prompt)
    } else if (provider === "anthropic") {
      result = await callAnthropic(prompt)
    } else {
      result = callMock(input)
    }
    logger.info(
      { provider, model: result.model, score: result.score, elapsedMs: Date.now() - startedAt },
      "ai: lead analysis complete",
    )
    return result
  } catch (err) {
    logger.error({ err, provider }, "ai: analysis failed, falling back to mock")
    return callMock(input)
  }
}
