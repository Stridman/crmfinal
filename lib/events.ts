/**
 * Tiny in-process event bus.  In a production multi-instance deployment
 * this should be replaced with Redis Pub/Sub, Postgres LISTEN/NOTIFY, or
 * a managed queue (SQS, Pub/Sub, etc.) so every instance sees every event.
 *
 * Subscribers are registered with `on(eventName, handler)`; events are
 * dispatched with `emitEvent(eventName, payload)`.  Handlers that throw
 * are caught and logged so one bad subscriber doesn't take down the rest.
 */

import { logger } from "@/lib/logger"
import { runLeadAnalysis } from "@/lib/ai/actions"

type EventName = string
type Handler = (payload: unknown) => void | Promise<void>

const subscribers = new Map<EventName, Set<Handler>>()

export function on(event: EventName, handler: Handler): () => void {
  let set = subscribers.get(event)
  if (!set) {
    set = new Set()
    subscribers.set(event, set)
  }
  set.add(handler)
  // Return an unsubscribe function for clean teardown in tests.
  return () => {
    set?.delete(handler)
  }
}

export async function emitEvent(event: EventName, payload: unknown): Promise<void> {
  const set = subscribers.get(event)
  if (!set || set.size === 0) {
    logger.debug({ event }, "events: no subscribers")
    return
  }
  await Promise.all(
    Array.from(set).map(async (handler) => {
      try {
        await handler(payload)
      } catch (err) {
        logger.error({ err, event }, "events: subscriber threw")
      }
    }),
  )
}

// ---------------------------------------------------------------------------
// Default subscribers
// ---------------------------------------------------------------------------

// 1. AI response agent — analyse the new lead, persist the score and
//    the drafted reply, and log an outbound interaction.
on("lead.created", async (payload) => {
  const p = payload as { leadId?: string; agencyId?: string; source?: string }
  if (!p?.leadId) return
  logger.info(
    { event: "lead.created", leadId: p.leadId, agencyId: p.agencyId, source: p.source },
    "ai: kicking off lead analysis",
  )
  try {
    const result = await runLeadAnalysis(p.leadId)
    if (result) {
      logger.info(
        {
          leadId: p.leadId,
          score: result.score,
          intent: result.intent,
          timeline: result.timeline,
          model: result.model,
        },
        "ai: lead analysis complete",
      )
    }
  } catch (err) {
    logger.error({ err, leadId: p.leadId }, "ai: lead analysis threw")
  }
})

// 2. Audit / log subscriber — useful for the dashboard activity feed
//    and for sending WhatsApp / email via Resend or Twilio.
on("lead.created", (payload) => {
  const p = payload as {
    agencyId: string
    leadId: string
    propertyId: string
    source: string
    lead: { full_name: string; email: string | null; phone: string | null }
    property: { id: string; title: string; price: number }
  }
  logger.info(
    {
      event: "lead.created",
      agencyId: p.agencyId,
      leadId: p.leadId,
      propertyId: p.propertyId,
      channel: "response_queued",
      to: p.lead.phone ?? p.lead.email ?? "(no contact)",
    },
    `response system: queued follow-up for ${p.lead.full_name} re "${p.property.title}"`,
  )
})
