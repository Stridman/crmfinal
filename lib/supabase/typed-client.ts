/**
 * Browser-safe typed Supabase client.
 * Use this from "use client" components and client-side code.
 */
import { createBrowserClient } from "@supabase/ssr"
import type { Database } from "@/lib/database.types"
import type { Lead } from "@/lib/database.types"

export type LeadWithAgent = Lead & {
  assigned_agent_name: string | null
  assigned_agent_email: string | null
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export function createBrowserSupabase() {
  return createBrowserClient<Database>(URL, KEY)
}
