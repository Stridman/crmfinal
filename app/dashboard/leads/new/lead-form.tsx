"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createBrowserSupabase } from "@/lib/supabase/typed-client"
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
import { Checkbox } from "@/components/ui/checkbox"

interface AgentOption {
  id: string
  full_name: string
}

export function LeadForm({ agents }: { agents: AgentOption[] }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [popiaConsent, setPopiaConsent] = useState(false)
  const [source, setSource] = useState("website")
  const [status, setStatus] = useState("new")
  const [propertyType, setPropertyType] = useState("")
  const [agentId, setAgentId] = useState("unassigned")

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const form = new FormData(e.currentTarget)
    const supabase = createBrowserSupabase()

    const { data: userData } = await supabase.auth.getUser()
    const user = userData.user
    if (!user) {
      setError("Not signed in")
      setLoading(false)
      return
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("agency_id")
      .eq("id", user.id)
      .single<{ agency_id: string }>()

    if (!profile) {
      setError("Profile not found")
      setLoading(false)
      return
    }

    const budgetMin = form.get("budget_min") ? Number(form.get("budget_min")) : null
    const budgetMax = form.get("budget_max") ? Number(form.get("budget_max")) : null

    const payload = {
      agency_id: profile.agency_id,
      full_name: String(form.get("full_name") ?? ""),
      email: (form.get("email") as string) || null,
      phone: (form.get("phone") as string) || null,
      whatsapp_number: (form.get("whatsapp_number") as string) || null,
      source,
      status,
      budget_min: budgetMin,
      budget_max: budgetMax,
      preferred_areas: ((form.get("preferred_areas") as string) || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      property_type_interest: propertyType || null,
      assigned_agent_id: agentId !== "unassigned" ? agentId : null,
      popia_consent_status: popiaConsent ? "granted" : "not_requested",
      popia_consent_at: popiaConsent ? new Date().toISOString() : null,
      popia_consent_version: popiaConsent ? "v1.0" : null,
      fica_status: "not_required",
      notes: (form.get("notes") as string) || null,
    }

    const { error: insertError } = await supabase
      .from("leads")
      .insert(payload as never)

    if (insertError) {
      setError(insertError.message)
      setLoading(false)
      return
    }

    router.push("/dashboard/leads")
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="full_name">Full name *</Label>
          <Input id="full_name" name="full_name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone</Label>
          <Input id="phone" name="phone" placeholder="+27 ..." />
        </div>
        <div className="space-y-2">
          <Label htmlFor="whatsapp_number">WhatsApp</Label>
          <Input id="whatsapp_number" name="whatsapp_number" placeholder="+27 ..." />
        </div>
        <div className="space-y-2">
          <Label htmlFor="source">Source</Label>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger id="source">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="website">Website</SelectItem>
              <SelectItem value="property24">Property24</SelectItem>
              <SelectItem value="privateproperty">PrivateProperty</SelectItem>
              <SelectItem value="facebook">Facebook</SelectItem>
              <SelectItem value="instagram">Instagram</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="referral">Referral</SelectItem>
              <SelectItem value="walk_in">Walk-in</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new">New</SelectItem>
              <SelectItem value="contacted">Contacted</SelectItem>
              <SelectItem value="qualified">Qualified</SelectItem>
              <SelectItem value="viewing">Viewing</SelectItem>
              <SelectItem value="offer">Offer</SelectItem>
              <SelectItem value="converted">Converted</SelectItem>
              <SelectItem value="lost">Lost</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="budget_min">Budget min (ZAR)</Label>
          <Input id="budget_min" name="budget_min" type="number" min={0} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="budget_max">Budget max (ZAR)</Label>
          <Input id="budget_max" name="budget_max" type="number" min={0} />
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="preferred_areas">Preferred areas (comma-separated)</Label>
          <Input
            id="preferred_areas"
            name="preferred_areas"
            placeholder="e.g. Sandton, Rosebank, Cape Town CBD"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="property_type_interest">Property type</Label>
          <Select value={propertyType} onValueChange={setPropertyType}>
            <SelectTrigger id="property_type_interest">
              <SelectValue placeholder="Any" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="house">House</SelectItem>
              <SelectItem value="apartment">Apartment</SelectItem>
              <SelectItem value="townhouse">Townhouse</SelectItem>
              <SelectItem value="vacant_land">Vacant land</SelectItem>
              <SelectItem value="commercial">Commercial</SelectItem>
              <SelectItem value="farm">Farm</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="assigned_agent_id">Assign to agent</Label>
          <Select value={agentId} onValueChange={setAgentId}>
            <SelectTrigger id="assigned_agent_id">
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {agents.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" name="notes" rows={4} />
      </div>

      <div className="flex items-start gap-3 rounded-md border bg-amber-50 p-4">
        <Checkbox
          id="popia"
          checked={popiaConsent}
          onCheckedChange={(v) => setPopiaConsent(v === true)}
        />
        <div>
          <Label htmlFor="popia" className="cursor-pointer">
            POPIA consent obtained
          </Label>
          <p className="text-xs text-muted-foreground">
            The lead has consented (in terms of the Protection of Personal Information Act) to being
            contacted and having their information stored.
          </p>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={loading}>
          {loading ? "Saving..." : "Save lead"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
