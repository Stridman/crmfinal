"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function SignupForm() {
  const router = useRouter()
  const [agencyName, setAgencyName] = useState("")
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const supabase = createClient()

    // 1. Create the agency first so we have its ID for the user's metadata
    //    (the handle_new_user trigger requires agency_id in raw_user_meta_data).
    const { data: agency, error: agencyError } = await supabase
      .from("agencies")
      .insert({ name: agencyName, contact_email: email } as never)
      .select("id")
      .single()

    if (agencyError || !agency) {
      setError(agencyError?.message ?? "Could not create agency")
      setLoading(false)
      return
    }

    // 2. Sign up the owner; the DB trigger will create profile + agent rows.
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, agency_id: (agency as { id: string } | null)?.id },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    })

    if (signUpError) {
      setError(signUpError.message)
      setLoading(false)
      return
    }

    // 3. If email confirmation is disabled, go straight to dashboard.
    router.push("/dashboard")
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="agency">Agency name</Label>
        <Input
          id="agency"
          required
          placeholder="e.g. Sandton Living Properties"
          value={agencyName}
          onChange={(e) => setAgencyName(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="fullName">Your full name</Label>
        <Input
          id="fullName"
          required
          placeholder="Jane Doe"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Work email</Label>
        <Input
          id="email"
          type="email"
          required
          placeholder="jane@agency.co.za"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Creating account..." : "Create agency account"}
      </Button>
    </form>
  )
}
