import { createClient } from "@/lib/supabase/server"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LeadForm } from "./lead-form"

export default async function NewLeadPage() {
  const supabase = createClient()
  const { data: agents } = await supabase
    .from("agents")
    .select("id, full_name")
    .eq("is_active", true)
    .order("full_name")

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">New lead</h1>
        <p className="text-muted-foreground">Capture a new prospect. POPIA consent is required before contacting them.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Lead details</CardTitle>
          <CardDescription>All fields are saved to your agency's data only.</CardDescription>
        </CardHeader>
        <CardContent>
          <LeadForm agents={agents ?? []} />
        </CardContent>
      </Card>
    </div>
  )
}
