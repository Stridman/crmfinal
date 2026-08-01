// Minimal daily-tasks.ts
import { createClient } from "@supabase/supabase-js"
import { logger } from "@/lib/logger"
import { renderTemplate } from "@/lib/messaging/templates"
import type { Database } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface QueuedTask {
  agencyId: string
  agencyName: string
  leadId: string
  leadName: string
  kind: "viewing_reminder" | "fica_followup"
  reason: string
  interactionId: string
  when: string
}

export interface DailyTasksReport {
  startedAt: string
  finishedAt: string
  viewingReminders: number
  ficaFollowUps: number
  totalQueued: number
  tasks: QueuedTask[]
  summaryEmailsSent: number
  errors: Array<{ agencyId?: string; leadId?: string; error: string }>
}

type RawViewing = {
  lead_id: string
  property_id: string | null
  metadata: { kind?: string; scheduled_at?: string; where?: string } | null
  lead: { id: string; full_name: string; agency_id: string; agencies: { name: string } | null } | null
  property: { id: string; title: string; address_line1: string | null; suburb: string | null; city: string | null; province: string | null; price: number; external_url: string | null } | null
}

async function findUpcomingViewings(supabase: any, withinHours = 24) {
  const now = new Date()
  const until = new Date(now.getTime() + withinHours * 3600 * 1000)
  const { data, error } = await supabase
    .from("interactions")
    .select(
      "lead_id, property_id, metadata, lead:leads(id, full_name, agency_id, agencies(name)), property:properties(id, title, address_line1, suburb, city, province, price, external_url)",
    )
    .eq("channel", "system")
    .eq("direction", "internal")
    .limit(500)
  if (error) return []
  const rows = (data ?? []) as unknown as RawViewing[]
  return rows
    .filter((r) => r.metadata && r.metadata.kind === "viewing_scheduled" && r.metadata.scheduled_at)
    .map((r) => ({
      ...r,
      scheduled_at: (r.metadata as { scheduled_at: string }).scheduled_at,
      where: (r.metadata as { where?: string }).where ?? "On-site",
    }))
    .filter((r) => {
      const t = new Date(r.scheduled_at)
      return t >= now && t <= until
    })
}

async function alreadyRemindedRecently(supabase: any, leadId: string, propertyId: string | null, withinHours = 24) {
  const since = new Date(Date.now() - withinHours * 3600 * 1000).toISOString()
  const { data } = await supabase
    .from("interactions")
    .select("id")
    .eq("lead_id", leadId)
    .eq("channel", "whatsapp")
    .eq("direction", "outbound")
    .contains("metadata", { template: "viewing_reminder" })
    .gte("created_at", since)
    .limit(1)
  if (data && data.length > 0) return true
  if (propertyId) {
    const { data: d2 } = await supabase
      .from("interactions")
      .select("id")
      .eq("lead_id", leadId)
      .eq("property_id", propertyId)
      .eq("channel", "whatsapp")
      .eq("direction", "outbound")
      .contains("metadata", { template: "viewing_reminder" })
      .gte("created_at", since)
      .limit(1)
    return !!(d2 && d2.length > 0)
  }
  return false
}

type FicaCandidate = {
  id: string
  full_name: string
  agency_id: string
  status: string
  agencies: { name: string } | null
}

async function findFicaFollowUps(supabase: any): Promise<FicaCandidate[]> {
  const threeDaysAgo = new Date(Date.now() - 3 * 86400 * 1000).toISOString()
  const { data, error } = await supabase
    .from("leads")
    .select("id, full_name, agency_id, status, agencies(name), fica_documents(id)")
    .not("status", "in", "(lost,unqualified,converted)")
    .limit(500)
  if (error) return []
  type Raw = { id: string; full_name: string; agency_id: string; status: string; agencies: { name: string } | null; fica_documents: Array<{ id: string }> | null }
  const rows = (data ?? []) as unknown as Raw[]
  const candidates: FicaCandidate[] = rows
    .filter((r) => (r.fica_documents ?? []).length === 0)
    .map((r) => ({ id: r.id, full_name: r.full_name, agency_id: r.agency_id, status: r.status, agencies: r.agencies }))
  if (candidates.length === 0) return []
  const ids = candidates.map((c) => c.id)
  const { data: lastInbound } = await supabase
    .from("interactions")
    .select("lead_id, created_at, direction")
    .in("lead_id", ids)
    .eq("direction", "inbound")
    .order("created_at", { ascending: false })
    .limit(500)
  const inboundByLead = new Map<string, string>()
  for (const row of (lastInbound ?? []) as Array<{ lead_id: string; created_at: string }>) {
    if (!inboundByLead.has(row.lead_id)) inboundByLead.set(row.lead_id, row.created_at)
  }
  return candidates.filter((c) => {
    const last = inboundByLead.get(c.id)
    if (!last) return true
    return new Date(last).getTime() < Date.parse(threeDaysAgo)
  })
}

async function queueMessage(
  supabase: any,
  args: {
    agencyId: string
    leadId: string
    leadName: string
    template: "viewing_reminder" | "property_match" | "custom"
    property?: { id: string; title: string; address: string; price: number; url?: string | null } | null
    customMessage?: string
    viewing?: { when: string; where: string }
    reason: string
  },
) {
  const { data: agency } = await supabase
    .from("agencies")
    .select("name")
    .eq("id", args.agencyId)
    .maybeSingle<{ name: string }>()
  if (!agency) return null
  const { data: lead } = await supabase
    .from("leads")
    .select("full_name, whatsapp_number, phone, email")
    .eq("id", args.leadId)
    .maybeSingle<{ full_name: string; whatsapp_number: string | null; phone: string | null; email: string | null }>()
  if (!lead) return null
  const rendered = renderTemplate(args.template, {
    lead: { full_name: lead.full_name, phone: lead.phone, whatsapp_number: lead.whatsapp_number, email: lead.email },
    agency: { name: agency.name },
    property: args.property ?? undefined,
    viewing: args.viewing,
    customMessage: args.customMessage,
  })
  const { data: interaction, error } = await supabase
    .from("interactions")
    .insert({
      agency_id: args.agencyId,
      lead_id: args.leadId,
      property_id: args.property?.id ?? null,
      channel: "whatsapp",
      direction: "outbound",
      subject: rendered.subject,
      body: rendered.body,
      external_id: "wa_" + crypto.randomUUID(),
      metadata: {
        template: args.template,
        queued_by: "daily-automation",
        reason: args.reason,
        property_ids: args.property ? [args.property.id] : [],
        to: lead.whatsapp_number ?? lead.phone ?? null,
        viewing: args.viewing,
      },
    } as never)
    .select("id").single<{ id: string }>()
  if (error || !interaction) return null
  return interaction.id
}

function htmlEscape(s: string): string {
  return s
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, """)
    .replace(/'/g, "&#39;")
}

async function sendSummaryEmail(toEmail: string, agencyName: string, tasks: QueuedTask[]) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return false
  const rows = tasks
    .map(
      (t) =>
        "<tr><td>" + htmlEscape(t.leadName) + "</td><td>" + (t.kind === "viewing_reminder" ? "Viewing reminder" : "FICA follow-up") + "</td><td>" + htmlEscape(t.reason) + "</td><td>" + htmlEscape(new Date(t.when).toLocaleString("en-ZA")) + "</td></tr>",
    )
    .join("")
  const html =
    "<h1>CRMprop - your tasks for today</h1>" +
    "<p>Hi " + htmlEscape(agencyName) + ",</p>" +
    "<p>" + tasks.length + " automation task(s) were queued for your agency today:</p>" +
    '<table style="border-collapse: collapse; width: 100%;"><thead><tr style="background: #f1f5f9;">' +
    '<th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">Lead</th>' +
    '<th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">Task</th>' +
    '<th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">Reason</th>' +
    '<th style="text-align: left; padding: 8px; border: 1px solid #cbd5e1;">When</th>' +
    "</tr></thead><tbody>" + rows + "</tbody></table>" +
    '<p style="margin-top: 16px;">Open your <a href="' + (process.env.NEXT_PUBLIC_SITE_URL ?? "https://crmprop.app") + '/dashboard/leads">CRMprop dashboard</a> to review and approve.</p>'
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
    body: JSON.stringify({
      from: process.env.RESEND_FROM ?? "CRMprop <noreply@crmprop.app>",
      to: [toEmail],
      subject: "[CRMprop] " + tasks.length + " task(s) queued for today",
      html,
    }),
  })
  return res.ok
}

export async function runDailyAutomation(): Promise<DailyTasksReport> {
  const startedAt = new Date()
  const supabase = makeServiceClient()
  const report: DailyTasksReport = {
    startedAt: startedAt.toISOString(),
    finishedAt: startedAt.toISOString(),
    viewingReminders: 0,
    ficaFollowUps: 0,
    totalQueued: 0,
    tasks: [],
    summaryEmailsSent: 0,
    errors: [],
  }

  try {
    const viewings = await findUpcomingViewings(supabase, 24)
    for (const v of viewings) {
      try {
        if (!v.lead) continue
        const already = await alreadyRemindedRecently(supabase, v.lead_id, v.property_id, 24)
        if (already) continue
        const property = v.property
          ? {
              id: v.property.id,
              title: v.property.title,
              address: [v.property.address_line1, v.property.suburb, v.property.city, v.property.province]
                .filter(Boolean)
                .join(", "),
              price: v.property.price,
              url: v.property.external_url ?? undefined,
            }
          : undefined
        const interactionId = await queueMessage(supabase, {
          agencyId: v.lead.agency_id,
          leadId: v.lead_id,
          leadName: v.lead.full_name,
          template: "viewing_reminder",
          property,
          viewing: { when: v.scheduled_at, where: v.where },
          reason: "Viewing on " + new Date(v.scheduled_at).toLocaleString("en-ZA"),
        })
        if (interactionId) {
          report.viewingReminders++
          report.tasks.push({
            agencyId: v.lead.agency_id,
            agencyName: v.lead.agencies?.name ?? "(unknown)",
            leadId: v.lead_id,
            leadName: v.lead.full_name,
            kind: "viewing_reminder",
            reason: "Viewing on " + new Date(v.scheduled_at).toLocaleString("en-ZA"),
            interactionId,
            when: new Date().toISOString(),
          })
        }
      } catch (e) {
        report.errors.push({ leadId: v.lead_id, error: e instanceof Error ? e.message : String(e) })
      }
    }
  } catch (e) {
    report.errors.push({ error: "viewing stage failed: " + (e instanceof Error ? e.message : String(e)) })
  }

  try {
    const fica = await findFicaFollowUps(supabase)
    for (const f of fica) {
      try {
        const firstName = f.full_name.split(" ")[0] || "there"
        const interactionId = await queueMessage(supabase, {
          agencyId: f.agency_id,
          leadId: f.id,
          leadName: f.full_name,
          template: "property_match",
          customMessage:
            "Hi " + firstName + ", just a friendly reminder that we still need your ID and proof of address on file before we can put pen to paper.  Please send them through when you have a moment - it only takes a minute and keeps things moving.",
          reason: "No FICA documents on file and no inbound message in the last 3 days",
        })
        if (interactionId) {
          report.ficaFollowUps++
          report.tasks.push({
            agencyId: f.agency_id,
            agencyName: f.agencies?.name ?? "(unknown)",
            leadId: f.id,
            leadName: f.full_name,
            kind: "fica_followup",
            reason: "FICA documents missing, no inbound message in 3+ days",
            interactionId,
            when: new Date().toISOString(),
          })
        }
      } catch (e) {
        report.errors.push({ leadId: f.id, error: e instanceof Error ? e.message : String(e) })
      }
    }
  } catch (e) {
    report.errors.push({ error: "fica stage failed: " + (e instanceof Error ? e.message : String(e)) })
  }

  try {
    const tasksByAgency = new Map<string, QueuedTask[]>()
    for (const t of report.tasks) {
      const arr = tasksByAgency.get(t.agencyId) ?? []
      arr.push(t)
      tasksByAgency.set(t.agencyId, arr)
    }
    for (const [agencyId, tasks] of tasksByAgency) {
      const { data: agency } = await supabase
        .from("agencies")
        .select("contact_email, name")
        .eq("id", agencyId)
        .maybeSingle<{ contact_email: string | null; name: string }>()
      if (agency && agency.contact_email) {
        const ok = await sendSummaryEmail(agency.contact_email, agency.name, tasks)
        if (ok) report.summaryEmailsSent++
      }
    }
  } catch (e) {
    report.errors.push({ error: "email stage failed: " + (e instanceof Error ? e.message : String(e)) })
  }

  report.totalQueued = report.tasks.length
  report.finishedAt = new Date().toISOString()
  return report
}
