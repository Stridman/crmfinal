import { Building2, ShieldCheck, Database } from "lucide-react"
import { getAgency } from "@/lib/supabase/server-queries"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export default async function AgencySettingsPage() {
  let agency: Awaited<ReturnType<typeof getAgency>> = null
  let loadError: string | null = null
  try {
    agency = await getAgency()
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load agency"
  }

  if (loadError) {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        {loadError}
      </div>
    )
  }

  if (!agency) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No agency found for your account.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Agency settings</h1>
        <p className="text-muted-foreground">Your agency details. Used on invoices and POPIA notices.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-sky-600" />
              <CardTitle>Company details</CardTitle>
            </div>
            <CardDescription>Basic information about your estate agency.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Row label="Name" value={agency.name} />
            <Row label="Registration #" value={agency.registration_no ?? "—"} />
            <Row label="VAT #" value={agency.vat_number ?? "—"} />
            <Row label="FFC #" value={agency.ffc_number ?? "—"} />
            <Row label="Email" value={agency.contact_email ?? "—"} />
            <Row label="Phone" value={agency.contact_phone ?? "—"} />
            <Row label="Address" value={agency.address ?? "—"} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <CardTitle>Compliance</CardTitle>
            </div>
            <CardDescription>POPIA and FICA compliance status for your agency.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span>POPIA</span>
              <Badge variant="success">Active</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              All leads stored under your account have explicit consent tracking and can be deleted
              on request in terms of the Protection of Personal Information Act.
            </p>
            <div className="mt-4 flex items-center justify-between">
              <span>FICA</span>
              <Badge variant="success">Active</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              FICA document storage is available for every lead and agent. Documents are stored in
              the <code>fica-documents</code> Supabase storage bucket.
            </p>
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-indigo-600" />
              <CardTitle>Data isolation</CardTitle>
            </div>
            <CardDescription>How your data is protected at the database level.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              All tables in your CRM have <strong>Row Level Security (RLS)</strong> enabled. Each
              row is scoped to your agency, and queries are automatically filtered to only return
              data that belongs to your agency.
            </p>
            <p>
              This is enforced at the PostgreSQL level, so even a misbehaving API call or a
              compromised access token can never read another agency's leads, properties or
              interactions.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b pb-2 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}
