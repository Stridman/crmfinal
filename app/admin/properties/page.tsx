import Link from "next/link"
import { Building2, Plus } from "lucide-react"
import { createClient } from "@supabase/supabase-js"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatZAR } from "@/lib/utils"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const statusColor: Record<string, "default" | "secondary" | "destructive" | "success" | "warning" | "info"> = {
  draft: "secondary",
  active: "success",
  under_offer: "warning",
  sold: "info",
  let: "info",
  withdrawn: "destructive",
}

export default async function AdminPropertiesPage() {
  const supabase = makeServiceClient()
  const { data: properties } = await supabase
    .from("properties")
    .select("id, title, status, price, suburb, city, bedrooms, bathrooms, garages, erf_size_sqm, created_at")
    .order("created_at", { ascending: false })
    .limit(200)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <Building2 className="h-7 w-7 text-sky-600" />
            Property management
          </h1>
          <p className="text-muted-foreground">Add, edit and view every mandate in your agency.</p>
        </div>
        <Button asChild>
          <Link href="/admin/properties/new">
            <Plus className="mr-2 h-4 w-4" /> New property
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All properties</CardTitle>
          <CardDescription>
            Status changes cascade to associated leads via{" "}
            <code>cascade_property_status_change()</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!properties || properties.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No properties yet. Click <strong>New property</strong> to add your first mandate.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Bed / Bath</TableHead>
                  <TableHead>Erf (m²)</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {properties.map((p) => {
                  const row = p as unknown as {
                    id: string
                    title: string
                    status: string
                    price: number
                    suburb: string | null
                    city: string | null
                    bedrooms: number | null
                    bathrooms: number | null
                    garages: number | null
                    erf_size_sqm: number | null
                  }
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Link
                          href={`/admin/properties/${row.id}`}
                          className="font-medium hover:underline"
                        >
                          {row.title}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusColor[row.status] ?? "secondary"} className="capitalize">
                          {row.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-semibold">{formatZAR(row.price)}</TableCell>
                      <TableCell>
                        {[row.suburb, row.city].filter(Boolean).join(", ") || "—"}
                      </TableCell>
                      <TableCell>
                        {row.bedrooms ?? "—"} / {row.bathrooms ?? "—"}
                      </TableCell>
                      <TableCell>{row.erf_size_sqm ? row.erf_size_sqm.toLocaleString("en-ZA") : "—"}</TableCell>
                      <TableCell>
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/admin/properties/${row.id}`}>Open</Link>
                        </Button>
                      </TableCell>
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
