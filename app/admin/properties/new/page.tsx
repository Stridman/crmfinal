import { createClient } from "@supabase/supabase-js"
import { ArrowLeft, Building2 } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PropertyForm } from "../property-form"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export default async function NewPropertyPage() {
  const supabase = makeServiceClient()

  // Pull the current user's agency + (if applicable) a default
  // listing agent so the form can be pre-filled sensibly.
  const {
    data: { user },
  } = await supabase.auth.getUser()
  let agencyId: string | null = null
  let defaultAgentId: string | null = null
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("agency_id")
      .eq("id", user.id)
      .maybeSingle<{ agency_id: string }>()
    if (profile) {
      agencyId = profile.agency_id
      const { data: agent } = await supabase
        .from("agents")
        .select("id")
        .eq("profile_id", user.id)
        .maybeSingle<{ id: string }>()
      if (agent) defaultAgentId = agent.id
    }
  }

  if (!agencyId) {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        Could not identify your agency. Please sign in again.
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-3 mb-2">
          <Link href="/admin/properties">
            <ArrowLeft className="mr-1 h-4 w-4" /> Back to properties
          </Link>
        </Button>
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Building2 className="h-7 w-7 text-sky-600" />
          New property
        </h1>
        <p className="text-muted-foreground">
          Fill in the mandate details.  You can add photos after saving.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Property details</CardTitle>
          <CardDescription>
            All standard South African real estate fields are supported.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PropertyForm
            mode="create"
            agencyId={agencyId}
            defaultAgentId={defaultAgentId}
          />
        </CardContent>
      </Card>
    </div>
  )
}
