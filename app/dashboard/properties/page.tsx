import { Plus, MapPin, Bed, Bath, Car } from "lucide-react"
import Link from "next/link"
import { listProperties } from "@/lib/supabase/server-queries"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatZAR } from "@/lib/utils"

const propertyStatusColor: Record<string, "default" | "secondary" | "destructive" | "success" | "warning" | "info"> = {
  draft: "secondary",
  active: "success",
  under_offer: "warning",
  sold: "info",
  let: "info",
  withdrawn: "destructive",
}

export default async function PropertiesPage() {
  let properties: Awaited<ReturnType<typeof listProperties>> = []
  let loadError: string | null = null
  try {
    properties = await listProperties()
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load properties"
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Properties</h1>
          <p className="text-muted-foreground">All your agency's listings.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/properties/new">
            <Plus className="mr-2 h-4 w-4" /> New property
          </Link>
        </Button>
      </div>

      {loadError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {loadError}
        </div>
      )}

      {properties.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No properties yet. Click <strong>New property</strong> to add your first listing.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {properties.map((p) => (
            <Card key={p.id} className="overflow-hidden">
              <div className="aspect-video bg-gradient-to-br from-sky-100 to-indigo-100" />
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-1 text-lg">{p.title}</CardTitle>
                  <Badge variant={propertyStatusColor[p.status] ?? "secondary"} className="capitalize">
                    {p.status.replace("_", " ")}
                  </Badge>
                </div>
                <CardDescription className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {[p.suburb, p.city, p.province].filter(Boolean).join(", ") || "South Africa"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-sky-700">{formatZAR(p.price)}</p>
                <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                  {p.bedrooms !== null && (
                    <span className="flex items-center gap-1">
                      <Bed className="h-3 w-3" /> {p.bedrooms}
                    </span>
                  )}
                  {p.bathrooms !== null && (
                    <span className="flex items-center gap-1">
                      <Bath className="h-3 w-3" /> {p.bathrooms}
                    </span>
                  )}
                  {p.garages !== null && (
                    <span className="flex items-center gap-1">
                      <Car className="h-3 w-3" /> {p.garages}
                    </span>
                  )}
                  {p.floor_area_sqm !== null && (
                    <span>{p.floor_area_sqm} m²</span>
                  )}
                </div>
                {p.features.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {p.features.slice(0, 4).map((f) => (
                      <Badge key={f} variant="outline" className="text-[10px]">
                        {f}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
