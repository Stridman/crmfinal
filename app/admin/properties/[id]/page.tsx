import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Building2, FileText, Printer, Sparkles } from "lucide-react"
import { createClient } from "@supabase/supabase-js"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { formatZAR, formatDate } from "@/lib/utils"
import { CmaButton } from "./cma-button"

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

export default async function AdminPropertyDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const supabase = makeServiceClient()
  const { data: property, error } = await supabase
    .from("properties")
    .select(
      "id, agency_id, title, description, property_type, status, price, price_negotiable, rates_and_taxes, levies, address_line1, address_line2, suburb, city, province, postal_code, bedrooms, bathrooms, garages, floor_area_sqm, erf_size_sqm, features, property24_id, privateproperty_id, external_url, created_at",
    )
    .eq("id", params.id)
    .maybeSingle()

  if (error || !property) notFound()
  const p = property as unknown as {
    id: string
    agency_id: string
    title: string
    description: string | null
    property_type: string
    status: string
    price: number
    price_negotiable: boolean
    rates_and_taxes: number | null
    levies: number | null
    address_line1: string | null
    address_line2: string | null
    suburb: string | null
    city: string | null
    province: string | null
    postal_code: string | null
    bedrooms: number | null
    bathrooms: number | null
    garages: number | null
    floor_area_sqm: number | null
    erf_size_sqm: number | null
    features: string[]
    property24_id: string | null
    privateproperty_id: string | null
    external_url: string | null
    created_at: string
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-3 mb-2">
            <Link href="/admin/properties">
              <ArrowLeft className="mr-1 h-4 w-4" /> Back to properties
            </Link>
          </Button>
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <Building2 className="h-7 w-7 text-sky-600" />
            {p.title}
          </h1>
          <p className="text-muted-foreground">
            {[p.address_line1, p.suburb, p.city].filter(Boolean).join(", ") || "No address on file"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={statusColor[p.status] ?? "secondary"} className="capitalize">
            {p.status.replace("_", " ")}
          </Badge>
          <CmaButton
            property={{
              id: p.id,
              title: p.title,
              property_type: p.property_type,
              status: p.status,
              price: p.price,
              address_line1: p.address_line1,
              suburb: p.suburb,
              city: p.city,
              province: p.province,
              bedrooms: p.bedrooms,
              bathrooms: p.bathrooms,
              garages: p.garages,
              floor_area_sqm: p.floor_area_sqm,
              erf_size_sqm: p.erf_size_sqm,
              features: p.features ?? [],
            }}
          />
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Basics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Type" value={<span className="capitalize">{p.property_type.replace("_", " ")}</span>} />
            <Row label="Asking price" value={<span className="font-semibold">{formatZAR(p.price)}</span>} />
            <Row label="Negotiable" value={p.price_negotiable ? "Yes" : "No"} />
            <Row label="Rates & taxes" value={p.rates_and_taxes ? `${formatZAR(p.rates_and_taxes)} / month` : "—"} />
            <Row label="Levies" value={p.levies ? `${formatZAR(p.levies)} / month` : "—"} />
            <Row label="Bedrooms" value={p.bedrooms ?? "—"} />
            <Row label="Bathrooms" value={p.bathrooms ?? "—"} />
            <Row label="Garages" value={p.garages ?? "—"} />
            <Row label="Floor area" value={p.floor_area_sqm ? `${p.floor_area_sqm} m²` : "—"} />
            <Row label="Erf size" value={p.erf_size_sqm ? `${p.erf_size_sqm} m²` : "—"} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Address</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Street" value={p.address_line1 ?? "—"} />
            <Row label="Suburb" value={p.suburb ?? "—"} />
            <Row label="City" value={p.city ?? "—"} />
            <Row label="Province" value={p.province ?? "—"} />
            <Row label="Postal code" value={p.postal_code ?? "—"} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Listings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Property24 ID" value={p.property24_id ?? "—"} />
            <Row label="PrivateProperty ID" value={p.privateproperty_id ?? "—"} />
            <Row
              label="External URL"
              value={
                p.external_url ? (
                  <a className="underline" href={p.external_url} target="_blank" rel="noopener noreferrer">
                    Open
                  </a>
                ) : (
                  "—"
                )
              }
            />
            <Row label="Created" value={formatDate(p.created_at)} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Description</CardTitle>
        </CardHeader>
        <CardContent>
          {p.description ? (
            <p className="whitespace-pre-wrap text-sm">{p.description}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No description yet.</p>
          )}
          {p.features && p.features.length > 0 && (
            <>
              <Separator className="my-4" />
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Features</p>
              <div className="flex flex-wrap gap-2">
                {p.features.map((f) => (
                  <Badge key={f} variant="outline">
                    {f}
                  </Badge>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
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
