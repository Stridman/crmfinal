import { listAgents } from "@/lib/supabase/server-queries"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const roleColor: Record<string, "default" | "secondary" | "destructive" | "success" | "warning" | "info"> = {
  owner: "info",
  manager: "warning",
  agent: "secondary",
}

export default async function AgentsPage() {
  let agents: Awaited<ReturnType<typeof listAgents>> = []
  let loadError: string | null = null
  try {
    agents = await listAgents()
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load agents"
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Agents</h1>
        <p className="text-muted-foreground">
          People who work at your agency. Only your agency will see these agents.
        </p>
      </div>

      {loadError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {loadError}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Team members</CardTitle>
          <CardDescription>EAAB numbers and FICA registration are tracked per agent.</CardDescription>
        </CardHeader>
        <CardContent>
          {agents.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No agents yet. The agency owner is created automatically on sign-up.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>EAAB #</TableHead>
                  <TableHead>FFC</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agents.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.full_name}</TableCell>
                    <TableCell>
                      <Badge variant={roleColor[a.role] ?? "secondary"} className="capitalize">
                        {a.role}
                      </Badge>
                    </TableCell>
                    <TableCell>{a.email ?? "—"}</TableCell>
                    <TableCell>{a.phone ?? "—"}</TableCell>
                    <TableCell>{a.eaab_number ?? "—"}</TableCell>
                    <TableCell>{a.ffc_registered ? "Yes" : "No"}</TableCell>
                    <TableCell>
                      <Badge variant={a.is_active ? "success" : "secondary"}>
                        {a.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
