import { notFound } from "next/navigation"
import { Mail, MessageSquare, Phone, ShieldCheck, ShieldOff } from "lucide-react"
import { createClient } from "@supabase/supabase-js"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { formatDate } from "@/lib/utils"
import { PreferencesForm } from "./preferences-form"

// ---------------------------------------------------------------------------
// Public POPIA preferences page
//
//   /[agencyId]/preferences/[leadId]
//
// This route does NOT live behind the dashboard layout — it is intentionally
// unauthenticated so a lead can manage their marketing consent directly.  The
// server action verifies the lead belongs to the agency in the URL before
// applying any change, and every change is recorded in `consent_audit_log`
// for POPIA Section 14 compliance.
// ---------------------------------------------------------------------------

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

interface LeadForPrefs {
  id: string
  agency_id: string
  full_name: string
  marketing_consent_whatsapp: boolean
  marketing_consent_email: boolean
  marketing_consent_sms: boolean
  marketing_consent_updated_at: string | null
  popia_consent_status: string
  agencies: { name: string; contact_email: string | null } | null
}

export default async function PreferencesPage({
  params,
}: {
  params: { agencyId: string; leadId: string }
}) {
  const service = makeServiceClient()

  const { data: leadData, error } = await service
    .from("leads")
    .select(
      "id, agency_id, full_name, marketing_consent_whatsapp, marketing_consent_email, marketing_consent_sms, marketing_consent_updated_at, popia_consent_status, agencies(name, contact_email)",
    )
    .eq("id", params.leadId)
    .maybeSingle<LeadForPrefs>()

  if (error || !leadData) notFound()
  const lead = leadData

  if (lead.agency_id !== params.agencyId) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-indigo-50 px-4 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight">Communication preferences</h1>
          <p className="mt-2 text-muted-foreground">
            Hi {lead.full_name.split(" ")[0]}, manage how <strong>{lead.agencies?.name ?? "your estate agency"}</strong> contacts you.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Marketing consent</CardTitle>
            <CardDescription>
              Changes are saved immediately and recorded for POPIA compliance.
              You can come back to this page at any time using the same link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PreferencesForm
              agencyId={lead.agency_id}
              leadId={lead.id}
              initial={{
                whatsapp: lead.marketing_consent_whatsapp,
                email: lead.marketing_consent_email,
                sms: lead.marketing_consent_sms,
              }}
              initialUpdatedAt={lead.marketing_consent_updated_at}
              generalStatus={lead.popia_consent_status}
            />

            <Separator className="my-6" />

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Last updated{" "}
                {lead.marketing_consent_updated_at
                  ? formatDate(lead.marketing_consent_updated_at)
                  : "—"}
              </span>
              <span>Lead ID: {lead.id.slice(0, 8)}…</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What is POPIA?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              The Protection of Personal Information Act (POPIA) gives you the right to choose
              how a company contacts you for marketing. Toggling a channel off here is immediate
              and binding — we will not contact you on that channel again unless you opt back in.
            </p>
            <p>
              For any privacy concern, contact{" "}
              {lead.agencies?.contact_email ? (
                <a className="underline" href={`mailto:${lead.agencies.contact_email}`}>
                  {lead.agencies.contact_email}
                </a>
              ) : (
                "your agency"
              )}
              .
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
