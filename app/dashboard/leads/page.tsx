import Link from "next/link"
import { Plus, ShieldCheck, ShieldOff } from "lucide-react"
import { listLeads, type LeadWithAgent } from "@/lib/supabase/server-queries"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatZAR, formatDate } from "@/lib/utils"

const statusColor: Record<string, "default" | "secondary" | "destructive" | "success" | "warning" | "info"> = {
  new: "info",
  contacted: "warning",
  qualified: "success",
  viewing: "info",
  offer: "warning",
  converted: "success",
  lost: "destructive",
  unqualified: "secondary",
}

const popiaColor: Record<string, "destructive" | "warning" | "success" | "secondary"> = {
  not_requested: "secondary",
  pending: "warning",
  granted: "success",
  declined: "destructive",
  withdrawn: "secondary",
}

const ficaColor: Record<string, "destructive" | "warning" | "success" | "secondary"> = {
  not_required: "secondary",
  requested: "warning",
  received: "warning",
  verified: "success",
  rejected: "destructive",
}

const scoreColor: Record<string, "destructive" | "warning" | "secondary"> = {
  hot: "destructive",
  warm: "warning",
  cold: "secondary",
}

export default async function LeadsPage() {
  let leads: LeadWithAgent[] = []
  let loadError: string | null = null
  try {
    leads = await listLeads()
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load leads"
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Leads</h1>
          <p className="text-muted-foreground">All your agency's leads in one place.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/leads/new">
            <Plus className="mr-2 h-4 w-4" /> New lead
          </Link>
        </Button>
      </div>

      {loadError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {loadError}. Did you run the SQL schema in <code>supabase/</code> and set your environment variables?
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>All leads</CardTitle>
          <CardDescription>
            POPIA consent, FICA status and AI Lead Score shown for each lead.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {leads.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No leads yet. Click <strong>New lead</strong> to add your first one.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Budget</TableHead>
                  <TableHead>POPIA</TableHead>
                  <TableHead>FICA</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => {
                  const score = (lead as unknown as { lead_score: string | null })
                    .lead_score
                  return (
                    <TableRow key={lead.id}>
                      <TableCell>
                        <Link
                          href={`/dashboard/leads/${lead.id}`}
                          className="block hover:underline"
                        >
                          <p className="font-medium">{lead.full_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {lead.email ?? "—"}
                          </p>
                        </Link>
                      </TableCell>
                      <TableCell>
                        {score ? (
                          <Badge
                            variant={scoreColor[score] ?? "secondary"}
                            className="uppercase"
                          >
                            {score}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="capitalize">
                        {lead.source.replace("_", " ")}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={statusColor[lead.status] ?? "secondary"}
                          className="capitalize"
                        >
                          {lead.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {lead.budget_min || lead.budget_max
                          ? `${formatZAR(lead.budget_min)} – ${formatZAR(lead.budget_max)}`
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {lead.popia_consent_status === "granted" ? (
                            <ShieldCheck className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <ShieldOff className="h-3 w-3 text-amber-600" />
                          )}
                          <Badge
                            variant={popiaColor[lead.popia_consent_status] ?? "secondary"}
                            className="capitalize"
                          >
                            {lead.popia_consent_status.replace("_", " ")}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={ficaColor[lead.fica_status] ?? "secondary"}
                          className="capitalize"
                        >
                          {lead.fica_status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>{lead.assigned_agent_name ?? "—"}</TableCell>
                      <TableCell>{formatDate(lead.created_at)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
