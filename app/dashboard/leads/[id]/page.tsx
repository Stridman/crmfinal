import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Sparkles } from "lucide-react"
import { createClient } from "@supabase/supabase-js"
import { createServerSupabase } from "@/lib/supabase/server-queries"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { formatZAR, formatDate } from "@/lib/utils"
import { ReanalyseButton } from "./reanalyse-button"
import { FicaVault } from "./fica-vault"
import { SmartMatchCarousel } from "./smart-match"
import { getFicaSignedUrl } from "@/lib/compliance/actions"
import { findSmartMatches } from "@/lib/leads/smart-match"
import { ChatPanel, type ChatMessage } from "./chat-panel"
import { ToastProvider } from "@/components/ui/use-toast"
import type { FicaDocument, FicaDocumentStatus, FicaDocumentType } from "@/lib/database.types"

type LeadDetail = {
  id: string
  agency_id: string
  full_name: string
  email: string | null
  phone: string | null
  whatsapp_number: string | null
  status: string
  source: string
  budget_min: number | null
  budget_max: number | null
  preferred_areas: string[] | null
  notes: string | null
  created_at: string
  intent: string | null
  timeline: string | null
  specific_needs: string | null
  lead_score: "hot" | "warm" | "cold" | null
  lead_score_reason: string | null
  ai_draft_subject: string | null
  ai_draft_body: string | null
  ai_analyzed_at: string | null
  ai_model: string | null
  assigned_agent_name: string | null
  agencies: { name: string } | null
}

interface FicaRow extends Pick<
  FicaDocument,
  "id" | "document_type" | "status" | "file_name" | "file_size_bytes" | "mime_type" | "uploaded_at" | "verified_at" | "file_url"
> {}

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export default async function LeadDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const supabase = createServerSupabase()
  const { data: leadData, error } = await supabase
    .from("v_leads_with_agent")
    .select("*")
    .eq("id", params.id)
    .maybeSingle<LeadDetail>()

  if (error || !leadData) notFound()
  const lead = leadData
  const service = makeServiceClient()

  const { data: ficaRows } = await service
    .from("fica_documents")
    .select("id, document_type, status, file_name, file_size_bytes, mime_type, uploaded_at, verified_at, file_url")
    .eq("lead_id", lead.id)
    .order("uploaded_at", { ascending: false })

  const matches = await findSmartMatches(
    {
      id: lead.id,
      budget_min: lead.budget_min,
      budget_max: lead.budget_max,
      preferred_areas: lead.preferred_areas,
      property_type_interest: (lead as unknown as { property_type_interest: string | null }).property_type_interest,
    },
    8,
  )

  const { data: interactionRows } = await service
    .from("interactions")
    .select("id, channel, direction, subject, body, created_at, metadata")
    .eq("lead_id", lead.id)
    .order("created_at", { ascending: false })
    .limit(50)
  const interactions: ChatMessage[] = ((interactionRows ?? []) as unknown as ChatMessage[])

  const { data: propRows } = await service
    .from("properties")
    .select("id, title")
    .eq("agency_id", lead.agency_id)
    .order("created_at", { ascending: false })
    .limit(50)
  const propertyOptions = (propRows ?? []).map((p) => ({
    id: (p as { id: string }).id,
    title: (p as { title: string }).title,
  }))

  const ficaPathMap: Record<string, string> = {}
  for (const d of (ficaRows ?? []) as FicaRow[]) {
    if (d.file_url) ficaPathMap[d.id] = d.file_url
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  let currentAgentId: string | null = null
  if (user) {
    const { data: agentRow } = await service
      .from("agents")
      .select("id")
      .eq("profile_id", user.id)
      .maybeSingle<{ id: string }>()
    if (agentRow) currentAgentId = agentRow.id
  }

  const scoreVariant =
    lead.lead_score === "hot"
      ? "destructive"
      : lead.lead_score === "warm"
        ? "warning"
        : "secondary"

  async function getSignedUrlForDoc(docId: string) {
    const path = ficaPathMap[docId]
    if (!path) return null
    return getFicaSignedUrl(path)
  }

  return (
    <ToastProvider>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Button variant="ghost" size="sm" asChild className="-ml-3 mb-2">
              <Link href="/dashboard/leads">
                <ArrowLeft className="mr-1 h-4 w-4" /> Back to leads
              </Link>
            </Button>
            <h1 className="text-3xl font-bold tracking-tight">{lead.full_name}</h1>
            <p className="text-muted-foreground">
              via {lead.source} • created {formatDate(lead.created_at)}
            </p>
          </div>
          <ReanalyseButton leadId={lead.id} hasDraft={Boolean(lead.ai_draft_body)} />
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Row label="Email" value={lead.email ?? "—"} />
              <Row label="Phone" value={lead.phone ?? "—"} />
              <Row label="Status" value={<span className="capitalize">{lead.status}</span>} />
              <Row label="Source" value={<span className="capitalize">{lead.source.replace("_", " ")}</span>} />
              <Row
                label="Budget"
                value={
                  lead.budget_min || lead.budget_max
                    ? formatZAR(lead.budget_min) + " – " + formatZAR(lead.budget_max)
                    : "—"
                }
              />
              <Row label="Areas" value={lead.preferred_areas?.join(", ") || "—"} />
              {lead.notes && (
                <>
                  <Separator className="my-2" />
                  <p className="text-xs font-semibold text-muted-foreground">Inquiry</p>
                  <p className="whitespace-pre-wrap text-sm">{lead.notes}</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-indigo-600" />
                  <CardTitle className="text-base">AI analysis</CardTitle>
                </div>
                {lead.lead_score && (
                  <Badge variant={scoreVariant} className="uppercase">
                    {lead.lead_score}
                  </Badge>
                )}
              </div>
              <CardDescription>
                {lead.ai_analyzed_at
                  ? "Last analysed " +
                    formatDate(lead.ai_analyzed_at) +
                    (lead.ai_model ? " with " + lead.ai_model : "")
                  : "Not yet analysed. Click Re-analyse to run the AI agent."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">Intent</p>
                  <p className="capitalize">{lead.intent ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">Timeline</p>
                  <p className="capitalize">{lead.timeline ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">Score reason</p>
                  <p className="text-muted-foreground">{lead.lead_score_reason ?? "—"}</p>
                </div>
              </div>
              <Separator />
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Specific needs</p>
                <p>{lead.specific_needs ?? "—"}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        <ChatPanel
          agencyId={lead.agency_id}
          leadId={lead.id}
          initialMessages={interactions}
          properties={propertyOptions}
        />

        <div className="grid gap-6 md:grid-cols-2">
          <SmartMatchCarousel
            matches={matches}
            lead={{
              full_name: lead.full_name,
              whatsapp_number: ((lead as unknown as { whatsapp_number: string | null }).whatsapp_number ?? null),
              phone: lead.phone,
            }}
            agencyName={lead.agencies?.name ?? "Your agency"}
          />
          <FicaVault
            agencyId={lead.agency_id}
            leadId={lead.id}
            documents={((ficaRows ?? []) as FicaRow[]).map((d) => ({
              id: d.id,
              document_type: d.document_type as FicaDocumentType,
              status: d.status as FicaDocumentStatus,
              file_name: d.file_name,
              file_size_bytes: d.file_size_bytes,
              mime_type: d.mime_type,
              uploaded_at: d.uploaded_at,
              verified_at: d.verified_at,
            }))}
            currentAgentId={currentAgentId}
            onSignedUrl={getSignedUrlForDoc}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">AI-drafted reply</CardTitle>
            <CardDescription>
              Send this via Resend (email) or Twilio / 360dialog (WhatsApp).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {lead.ai_draft_body ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">Subject</p>
                  <p className="text-sm font-medium">{lead.ai_draft_subject}</p>
                </div>
                <Separator />
                <pre className="whitespace-pre-wrap rounded-md bg-slate-50 p-4 text-sm font-sans">
{lead.ai_draft_body}
                </pre>
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No draft yet. Click <strong>Re-analyse</strong> in the top right to generate one.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </ToastProvider>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium">{value}</span>
    </div>
  )
}
