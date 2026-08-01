import { Eye, Home, MessageSquare, Users } from "lucide-react"
import { createServerSupabase } from "@/lib/supabase/server-queries"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatZAR, formatDate } from "@/lib/utils"

export default async function DashboardOverview() {
  const supabase = createServerSupabase()

  const [leads, properties, interactions, activeListings] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }),
    supabase.from("properties").select("id", { count: "exact", head: true }),
    supabase.from("interactions").select("id", { count: "exact", head: true }),
    supabase.from("properties").select("id", { count: "exact", head: true }).eq("status", "active"),
  ])

  const stats = [
    { label: "Total leads", value: leads.count ?? 0, icon: Users, color: "text-sky-600" },
    { label: "Properties", value: properties.count ?? 0, icon: Home, color: "text-emerald-600" },
    { label: "Active listings", value: activeListings.count ?? 0, icon: Eye, color: "text-indigo-600" },
    { label: "Interactions", value: interactions.count ?? 0, icon: MessageSquare, color: "text-amber-600" },
  ]

  const { data: recentLeads } = await supabase
    .from("v_leads_with_agent")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(5)

  const recent = (recentLeads ?? []) as unknown as Array<{
    id: string
    full_name: string
    status: string
    source: string
    created_at: string
    budget_min: number | null
    budget_max: number | null
    assigned_agent_name: string | null
  }>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Overview</h1>
        <p className="text-muted-foreground">A snapshot of your agency's pipeline today.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{s.label}</CardTitle>
              <s.icon className={`h-4 w-4 ${s.color}`} />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{s.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent leads</CardTitle>
          <CardDescription>The 5 newest leads in your agency.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No leads yet. Add your first lead from the Leads page.
            </p>
          ) : (
            <div className="space-y-3">
              {recent.map((lead) => (
                <div key={lead.id} className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <p className="font-medium">{lead.full_name}</p>
                    <p className="text-xs text-muted-foreground">
                      via {lead.source} • {formatDate(lead.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {lead.budget_min && lead.budget_max ? (
                      <span className="text-xs text-muted-foreground">
                        {formatZAR(lead.budget_min)} – {formatZAR(lead.budget_max)}
                      </span>
                    ) : null}
                    <Badge variant="secondary" className="capitalize">
                      {lead.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
