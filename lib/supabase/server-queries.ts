/**
 * Server-only typed Supabase queries.  These use the `cookies()` API from
 * `next/headers` so they can ONLY be imported from server components,
 * server actions or route handlers.  Do NOT import from client code.
 */
import "server-only"
import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { cookies } from "next/headers"
import type { Database } from "@/lib/database.types"
import type {
  Agency,
  Agent,
  FicaDocument,
  Interaction,
  Lead,
  Property,
} from "@/lib/database.types"

export type LeadWithAgent = Lead & {
  assigned_agent_name: string | null
  assigned_agent_email: string | null
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export function createServerSupabase() {
  const cookieStore = cookies()
  return createServerClient<Database>(URL, KEY, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value, ...options })
        } catch {}
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore.set({ name, value: "", ...options })
        } catch {}
      },
    },
  })
}

export async function getAgency(): Promise<Agency | null> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase.from("agencies").select("*").maybeSingle()
  if (error) throw error
  return data
}

export async function listAgents(): Promise<Agent[]> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase.from("agents").select("*").order("full_name")
  if (error) throw error
  return data ?? []
}

export async function listLeads(): Promise<LeadWithAgent[]> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase
    .from("v_leads_with_agent")
    .select("*")
    .order("created_at", { ascending: false })
  if (error) throw error
  return (data ?? []) as LeadWithAgent[]
}

export async function listProperties(): Promise<Property[]> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase
    .from("properties")
    .select("*")
    .order("created_at", { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function listInteractions(): Promise<Interaction[]> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase
    .from("interactions")
    .select("*")
    .order("occurred_at", { ascending: false })
    .limit(100)
  if (error) throw error
  return data ?? []
}

export async function listFicaDocuments(): Promise<FicaDocument[]> {
  const supabase = createServerSupabase()
  const { data, error } = await supabase
    .from("fica_documents")
    .select("*")
    .order("created_at", { ascending: false })
  if (error) throw error
  return data ?? []
}
