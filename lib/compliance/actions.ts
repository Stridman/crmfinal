"use server"

/**
 * Compliance server actions: FICA vault uploads + POPIA preference updates.
 *
 * All FICA uploads go to the `fica-documents` Supabase storage bucket,
 * which is private and scoped per-agency by RLS policies
 * (see `supabase/05_compliance.sql`).
 *
 * File path convention enforced here:
 *   <agency_id>/<lead_id>/<uuid>-<safe-filename>
 *
 * That structure lets the storage RLS policy check the agency id from
 * the path's first segment.
 */

import { createClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { logger } from "@/lib/logger"
import type { Database, FicaDocumentType } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const MAX_BYTES = 20 * 1024 * 1024 // 20 MB
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
])

function safeFileName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 100)
}

function buildStoragePath(agencyId: string, leadId: string, originalName: string) {
  const uuid = crypto.randomUUID()
  return `${agencyId}/${leadId}/${uuid}-${safeFileName(originalName)}`
}

// ---------------------------------------------------------------------------
// 1. FICA Vault — upload, list, mark verified, delete
// ---------------------------------------------------------------------------

export interface UploadFicaInput {
  agencyId: string
  leadId: string
  documentType: FicaDocumentType
  file: File
  notes?: string
}

export async function uploadFicaDocument(input: UploadFicaInput) {
  const supabase = makeServiceClient()
  const { agencyId, leadId, documentType, file, notes } = input

  if (!ALLOWED_MIME.has(file.type)) {
    return { ok: false as const, error: `Unsupported file type: ${file.type}. Allowed: PDF, JPG, PNG, WebP.` }
  }
  if (file.size > MAX_BYTES) {
    return { ok: false as const, error: `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB, max 20 MB).` }
  }

  const path = buildStoragePath(agencyId, leadId, file.name)

  // 1. Upload to storage
  const { error: uploadError } = await supabase.storage
    .from("fica-documents")
    .upload(path, file, { contentType: file.type, upsert: false })

  if (uploadError) {
    logger.error({ err: uploadError, path }, "fica: upload failed")
    return { ok: false as const, error: uploadError.message }
  }

  // 2. Insert the metadata row
  const { data: doc, error: insertError } = await supabase
    .from("fica_documents")
    .insert({
      agency_id: agencyId,
      lead_id: leadId,
      document_type: documentType,
      status: "received",
      file_name: file.name,
      file_url: path,                    // store the path; signed URL is built on read
      file_size_bytes: file.size,
      mime_type: file.type,
      uploaded_at: new Date().toISOString(),
      notes: notes ?? null,
    } as never)
    .select("id")
    .single<{ id: string }>()

  if (insertError || !doc) {
    logger.error({ err: insertError, path }, "fica: metadata insert failed")
    // Try to clean up the uploaded file
    await supabase.storage.from("fica-documents").remove([path])
    return { ok: false as const, error: insertError?.message ?? "Failed to save metadata" }
  }

  // 3. Bump the lead's fica_status to "received" if it was not_required/requested
  await supabase
    .from("leads")
    .update({ fica_status: "received" } as never)
    .eq("id", leadId)

  revalidatePath(`/dashboard/leads/${leadId}`)
  logger.info(
    { leadId, documentType, size: file.size, path },
    "fica: document uploaded",
  )
  return { ok: true as const, id: doc.id }
}

export async function getFicaSignedUrl(path: string, expiresInSec = 300) {
  const supabase = makeServiceClient()
  const { data, error } = await supabase.storage
    .from("fica-documents")
    .createSignedUrl(path, expiresInSec)
  if (error || !data) {
    logger.error({ err: error, path }, "fica: signed url failed")
    return null
  }
  return data.signedUrl
}

export async function markFicaVerified(documentId: string, verifierAgentId: string) {
  const supabase = makeServiceClient()
  const { data, error } = await supabase
    .from("fica_documents")
    .update({
      status: "verified",
      verified_at: new Date().toISOString(),
      verified_by: verifierAgentId,
    } as never)
    .eq("id", documentId)
    .select("lead_id")
    .single<{ lead_id: string }>()

  if (error || !data) {
    logger.error({ err: error, documentId }, "fica: verify failed")
    return { ok: false as const, error: error?.message ?? "Failed to verify" }
  }
  // Bump the lead's overall FICA status to verified.
  await supabase
    .from("leads")
    .update({ fica_status: "verified" } as never)
    .eq("id", data.lead_id)
  revalidatePath(`/dashboard/leads/${data.lead_id}`)
  return { ok: true as const }
}

export async function deleteFicaDocument(documentId: string) {
  const supabase = makeServiceClient()
  const { data: doc, error: fetchError } = await supabase
    .from("fica_documents")
    .select("id, file_url, lead_id")
    .eq("id", documentId)
    .maybeSingle<{ id: string; file_url: string | null; lead_id: string | null }>()
  if (fetchError || !doc) {
    return { ok: false as const, error: fetchError?.message ?? "Not found" }
  }
  if (doc.file_url) {
    await supabase.storage.from("fica-documents").remove([doc.file_url])
  }
  await supabase.from("fica_documents").delete().eq("id", documentId)
  if (doc.lead_id) revalidatePath(`/dashboard/leads/${doc.lead_id}`)
  return { ok: true as const }
}

// ---------------------------------------------------------------------------
// 2. POPIA preferences — public route. Uses an ANON client scoped to the
//    lead's RLS-visible record. Writes are performed via a server action
//    that uses the service-role client, so we still need the lead to be
//    findable by id (which is fine — leads are not enumerable).
// ---------------------------------------------------------------------------

export interface UpdatePopiaInput {
  agencyId: string
  leadId: string
  whatsapp: boolean
  email: boolean
  sms: boolean
  /** When the lead is revoking all marketing consent, we also set
   *  popia_consent_status = "withdrawn" on the lead. */
  withdrawAll?: boolean
}

export async function updatePopiaPreferences(input: UpdatePopiaInput) {
  const supabase = makeServiceClient()
  const requestHeaders = headers()

  // 1. Confirm the lead belongs to the claimed agency.
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, agency_id, popia_consent_status, marketing_consent_whatsapp, marketing_consent_email, marketing_consent_sms")
    .eq("id", input.leadId)
    .maybeSingle()
  if (leadError || !lead) {
    return { ok: false as const, error: "Lead not found" }
  }
  if ((lead as unknown as { agency_id: string }).agency_id !== input.agencyId) {
    logger.warn({ leadId: input.leadId, inputAgencyId: input.agencyId }, "popia: agency mismatch")
    return { ok: false as const, error: "Lead not found" }
  }

  const previous = lead as unknown as {
    popia_consent_status: string
    marketing_consent_whatsapp: boolean
    marketing_consent_email: boolean
    marketing_consent_sms: boolean
  }

  // 2. Build the audit entries — one per channel that actually changed.
  const auditEntries: Array<{
    agency_id: string
    lead_id: string
    channel: "whatsapp" | "email" | "sms" | "popia_general"
    granted: boolean
    changed_by: string
    source_ip: string | null
    user_agent: string | null
  }> = []
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null
  const ua = requestHeaders.get("user-agent") ?? null
  const changedBy = `lead:${input.leadId}`

  if (previous.marketing_consent_whatsapp !== input.whatsapp) {
    auditEntries.push({
      agency_id: input.agencyId,
      lead_id: input.leadId,
      channel: "whatsapp",
      granted: input.whatsapp,
      changed_by: changedBy,
      source_ip: ip,
      user_agent: ua,
    })
  }
  if (previous.marketing_consent_email !== input.email) {
    auditEntries.push({
      agency_id: input.agencyId,
      lead_id: input.leadId,
      channel: "email",
      granted: input.email,
      changed_by: changedBy,
      source_ip: ip,
      user_agent: ua,
    })
  }
  if (previous.marketing_consent_sms !== input.sms) {
    auditEntries.push({
      agency_id: input.agencyId,
      lead_id: input.leadId,
      channel: "sms",
      granted: input.sms,
      changed_by: changedBy,
      source_ip: ip,
      user_agent: ua,
    })
  }
  if (input.withdrawAll) {
    auditEntries.push({
      agency_id: input.agencyId,
      lead_id: input.leadId,
      channel: "popia_general",
      granted: false,
      changed_by: changedBy,
      source_ip: ip,
      user_agent: ua,
    })
  }

  // 3. Update the lead.
  const update: Record<string, unknown> = {
    marketing_consent_whatsapp: input.whatsapp,
    marketing_consent_email: input.email,
    marketing_consent_sms: input.sms,
    marketing_consent_updated_at: new Date().toISOString(),
  }
  if (input.withdrawAll) {
    update.popia_consent_status = "withdrawn"
  } else if (input.whatsapp || input.email || input.sms) {
    // Opting in to *any* marketing channel implies general POPIA consent.
    if (previous.popia_consent_status === "not_requested" || previous.popia_consent_status === "pending") {
      update.popia_consent_status = "granted"
    }
  }
  const { error: updateError } = await supabase
    .from("leads")
    .update(update as never)
    .eq("id", input.leadId)

  if (updateError) {
    logger.error({ err: updateError, leadId: input.leadId }, "popia: update failed")
    return { ok: false as const, error: updateError.message }
  }

  // 4. Write the audit entries.
  if (auditEntries.length > 0) {
    await supabase.from("consent_audit_log").insert(auditEntries as never)
  }

  logger.info(
    { leadId: input.leadId, changes: auditEntries.length },
    "popia: preferences updated",
  )

  return { ok: true as const, changes: auditEntries.length }
}
