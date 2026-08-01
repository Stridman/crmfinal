"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  createProperty,
  updateProperty,
  type PropertyTypeInput,
} from "@/lib/properties/actions"

export interface PropertyFormInitial {
  id?: string
  title: string
  description: string | null
  propertyType: PropertyTypeInput
  status: "draft" | "active" | "under_offer" | "sold" | "let" | "withdrawn"
  price: number
  priceNegotiable: boolean
  ratesAndTaxes: number | null
  levies: number | null
  addressLine1: string | null
  addressLine2: string | null
  suburb: string | null
  city: string | null
  province: string | null
  postalCode: string | null
  bedrooms: number | null
  bathrooms: number | null
  garages: number | null
  floorAreaSqm: number | null
  erfSizeSqm: number | null
  features: string[]
  property24Id: string | null
  privatepropertyId: string | null
  externalUrl: string | null
}

interface PropertyFormProps {
  mode: "create" | "edit"
  agencyId: string
  defaultAgentId?: string | null
  initial?: PropertyFormInitial
}

const PROPERTY_TYPES: PropertyTypeInput[] = [
  "house",
  "apartment",
  "townhouse",
  "vacant_land",
  "commercial",
  "industrial",
  "farm",
  "other",
]

const STATUS_OPTIONS: PropertyFormInitial["status"][] = [
  "draft",
  "active",
  "under_offer",
  "sold",
  "let",
  "withdrawn",
]

const PROVINCES = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "Northern Cape",
  "North West",
  "Western Cape",
]

const empty: PropertyFormInitial = {
  title: "",
  description: null,
  propertyType: "house",
  status: "draft",
  price: 0,
  priceNegotiable: true,
  ratesAndTaxes: null,
  levies: null,
  addressLine1: null,
  addressLine2: null,
  suburb: null,
  city: null,
  province: null,
  postalCode: null,
  bedrooms: null,
  bathrooms: null,
  garages: null,
  floorAreaSqm: null,
  erfSizeSqm: null,
  features: [],
  property24Id: null,
  privatepropertyId: null,
  externalUrl: null,
}

function num(v: string): number | null {
  if (v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function PropertyForm({ mode, agencyId, initial }: PropertyFormProps) {
  const router = useRouter()
  const [data, setData] = useState<PropertyFormInitial>(initial ?? empty)
  const [featuresInput, setFeaturesInput] = useState(
    (initial?.features ?? []).join(", "),
  )
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function set<K extends keyof PropertyFormInitial>(key: K, value: PropertyFormInitial[K]) {
    setData((d) => ({ ...d, [key]: value }))
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const features = featuresInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    startTransition(async () => {
      const base = {
        agencyId,
        title: data.title.trim(),
        description: data.description?.trim() || null,
        propertyType: data.propertyType,
        status: data.status,
        price: Number(data.price) || 0,
        priceNegotiable: data.priceNegotiable,
        ratesAndTaxes: data.ratesAndTaxes,
        levies: data.levies,
        addressLine1: data.addressLine1?.trim() || null,
        addressLine2: data.addressLine2?.trim() || null,
        suburb: data.suburb?.trim() || null,
        city: data.city?.trim() || null,
        province: data.province,
        postalCode: data.postalCode?.trim() || null,
        bedrooms: data.bedrooms,
        bathrooms: data.bathrooms,
        garages: data.garages,
        floorAreaSqm: data.floorAreaSqm,
        erfSizeSqm: data.erfSizeSqm,
        features,
        property24Id: data.property24Id?.trim() || null,
        privatepropertyId: data.privatepropertyId?.trim() || null,
        facebookMarketplaceId: null,
        externalUrl: data.externalUrl?.trim() || null,
      }

      if (mode === "create") {
        const result = await createProperty(base)
        if (!result.ok) {
          setError(result.error)
          return
        }
        router.push(`/admin/properties/${result.id}`)
        router.refresh()
      } else {
        if (!data.id) {
          setError("Missing property id")
          return
        }
        const result = await updateProperty(data.id, base)
        if (!result.ok) {
          setError(result.error)
          return
        }
        router.refresh()
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Basics</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              required
              value={data.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="3-bed house in Sandton with pool"
            />
          </div>
          <div className="space-y-2">
            <Label>Type</Label>
            <Select
              value={data.propertyType}
              onValueChange={(v) => set("propertyType", v as PropertyTypeInput)}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PROPERTY_TYPES.map((t) => (
                  <SelectItem key={t} value={t} className="capitalize">
                    {t.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select
              value={data.status}
              onValueChange={(v) => set("status", v as PropertyFormInitial["status"])}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            rows={4}
            value={data.description ?? ""}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Pricing</legend>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="price">Price (ZAR) *</Label>
            <Input
              id="price"
              type="number"
              min={0}
              required
              value={data.price}
              onChange={(e) => set("price", Number(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rates">Rates and taxes (monthly)</Label>
            <Input
              id="rates"
              type="number"
              min={0}
              value={data.ratesAndTaxes ?? ""}
              onChange={(e) => set("ratesAndTaxes", num(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="levies">Levies (monthly)</Label>
            <Input
              id="levies"
              type="number"
              min={0}
              value={data.levies ?? ""}
              onChange={(e) => set("levies", num(e.target.value))}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={data.priceNegotiable}
            onChange={(e) => set("priceNegotiable", e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Price is negotiable
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Address</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="address1">Street address</Label>
            <Input
              id="address1"
              value={data.addressLine1 ?? ""}
              onChange={(e) => set("addressLine1", e.target.value)}
              placeholder="123 Main Road"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="suburb">Suburb</Label>
            <Input
              id="suburb"
              value={data.suburb ?? ""}
              onChange={(e) => set("suburb", e.target.value)}
              placeholder="Sandton"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="city">City</Label>
            <Input
              id="city"
              value={data.city ?? ""}
              onChange={(e) => set("city", e.target.value)}
              placeholder="Johannesburg"
            />
          </div>
          <div className="space-y-2">
            <Label>Province</Label>
            <Select
              value={data.province ?? ""}
              onValueChange={(v) => set("province", v)}
            >
              <SelectTrigger><SelectValue placeholder="Choose province" /></SelectTrigger>
              <SelectContent>
                {PROVINCES.map((p) => (
                  <SelectItem key={p} value={p}>{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="postal">Postal code</Label>
            <Input
              id="postal"
              value={data.postalCode ?? ""}
              onChange={(e) => set("postalCode", e.target.value)}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Property details</legend>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="beds">Bedrooms</Label>
            <Input
              id="beds"
              type="number"
              min={0}
              value={data.bedrooms ?? ""}
              onChange={(e) => set("bedrooms", num(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="baths">Bathrooms</Label>
            <Input
              id="baths"
              type="number"
              min={0}
              value={data.bathrooms ?? ""}
              onChange={(e) => set("bathrooms", num(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="garages">Garages</Label>
            <Input
              id="garages"
              type="number"
              min={0}
              value={data.garages ?? ""}
              onChange={(e) => set("garages", num(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="floor">Floor area (m²)</Label>
            <Input
              id="floor"
              type="number"
              min={0}
              value={data.floorAreaSqm ?? ""}
              onChange={(e) => set("floorAreaSqm", num(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="erf">Erf size (m²)</Label>
            <Input
              id="erf"
              type="number"
              min={0}
              value={data.erfSizeSqm ?? ""}
              onChange={(e) => set("erfSizeSqm", num(e.target.value))}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="features">Features (comma separated)</Label>
          <Input
            id="features"
            value={featuresInput}
            onChange={(e) => setFeaturesInput(e.target.value)}
            placeholder="Pool, Pet friendly, Solar, 24h security"
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Portal IDs (optional)</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="p24">Property24 listing ID</Label>
            <Input
              id="p24"
              value={data.property24Id ?? ""}
              onChange={(e) => set("property24Id", e.target.value)}
              placeholder="T12345"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pp">PrivateProperty listing ID</Label>
            <Input
              id="pp"
              value={data.privatepropertyId ?? ""}
              onChange={(e) => set("privatepropertyId", e.target.value)}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="external">External URL</Label>
            <Input
              id="external"
              value={data.externalUrl ?? ""}
              onChange={(e) => set("externalUrl", e.target.value)}
              placeholder="https://www.property24.com/listing/..."
            />
          </div>
        </div>
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={isPending}>
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {mode === "create" ? "Create property" : "Save changes"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isPending}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
