/**
 * WhatsApp Business API message templates.
 *
 * In production these would be fetched from the Meta WhatsApp Business
 * API; here we keep them as plain strings so the simulator can be
 * exercised end-to-end without an external account.
 */

export type MessageTemplateType =
  | "portal_response"
  | "viewing_reminder"
  | "property_match"
  | "custom"

export interface MessageContext {
  lead: {
    full_name: string
    first_name?: string
    email?: string | null
    phone?: string | null
    whatsapp_number?: string | null
  }
  agency: { name: string }
  property?: {
    id: string
    title: string
    address: string
    price: number
    url?: string | null
  }
  viewing?: {
    when: string        // ISO datetime
    where: string       // e.g. "On-site at the property"
  }
  customMessage?: string
  propertyIds?: string[]
}

const firstName = (lead: MessageContext["lead"]) =>
  (lead.first_name ?? lead.full_name.split(" ")[0]) || "there"

export function renderTemplate(
  type: MessageTemplateType,
  ctx: MessageContext,
): { subject: string; body: string } {
  const p = ctx.property
  const lines: string[] = []
  let subject = "CRMprop"

  switch (type) {
    case "portal_response": {
      subject = `Re: ${p?.title ?? "your enquiry"}`
      lines.push(
        `Hi ${firstName(ctx.lead)}! 👋`,
        ``,
        `Thanks for your enquiry on *${p?.title ?? "our listing"}* (${p?.address ?? "the property"}).`,
        ``,
        `I'd love to help. Could you let me know a little more about what you're looking for — a viewing this week, or are you still comparing options?`,
        ``,
        `Warm regards,`,
        `${ctx.agency.name}`,
      )
      break
    }
    case "viewing_reminder": {
      subject = `Viewing reminder: ${p?.title ?? "your appointment"}`
      lines.push(
        `Hi ${firstName(ctx.lead)}! 👋`,
        ``,
        `Just confirming your viewing of *${p?.title}* on ${ctx.viewing?.when ?? "the scheduled time"}.`,
        ``,
        `📍 ${ctx.viewing?.where ?? p?.address ?? "On-site"}`,
        ``,
        `Reply YES to confirm, RESCHEDULE if the time doesn't work.`,
        ``,
        `${ctx.agency.name}`,
      )
      break
    }
    case "property_match": {
      subject = `Property match for you: ${p?.title ?? "new listing"}`
      lines.push(
        `Hi ${firstName(ctx.lead)}!`,
        ``,
        `We have a property that matches what you're looking for:`,
        ``,
        `🏠 *${p?.title ?? "New listing"}*`,
        `📍 ${p?.address ?? "—"}`,
        `💰 R ${(p?.price ?? 0).toLocaleString("en-ZA")}`,
        ``,
        p?.url ? `View it here: ${p.url}` : "Let me know if you'd like more details.",
        ``,
        `Reply to this message and I'll send you more details or arrange a viewing.`,
        ``,
        `— ${ctx.agency.name}`,
      )
      break
    }
    case "custom":
    default: {
      subject = "Message from your agent"
      lines.push(
        ctx.customMessage?.trim() ||
          `Hi ${firstName(ctx.lead)}, a quick update from ${ctx.agency.name}.`,
      )
      break
    }
  }

  return { subject, body: lines.join("\n") }
}

export function whatsappLink(phone: string, body: string): string {
  const digits = phone.replace(/\D/g, "")
  return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`
}

export function statusForTemplate(type: MessageTemplateType): string {
  // Map template type → lead pipeline stage
  switch (type) {
    case "portal_response":
      return "contacted"
    case "viewing_reminder":
      return "viewing"
    case "property_match":
      return "qualified"
    case "custom":
    default:
      return "contacted"
  }
}
