import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Sidebar } from "@/components/dashboard/sidebar"
import { TopBar } from "@/components/dashboard/topbar"
import type { AgentRole } from "@/lib/database.types"

type ProfileRow = {
  full_name: string
  role: AgentRole
  agencies: { name: string } | null
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/login")

  // Fetch the user's profile (and agency) so we can display the agency name
  // in the top bar.  RLS ensures only the current user's row is returned.
  const { data: profileData } = await supabase
    .from("profiles")
    .select("full_name, role, agencies(name)")
    .eq("id", user.id)
    .maybeSingle()

  const profile = profileData as unknown as ProfileRow | null

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <TopBar
          user={{
            email: user.email ?? "",
            fullName: profile?.full_name ?? user.email ?? "",
            role: profile?.role ?? "agent",
            agencyName: profile?.agencies?.name ?? "Your agency",
          }}
        />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  )
}
