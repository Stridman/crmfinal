"use server"

/**
 * Property Management server actions.
 *  - create / update / delete a property (and cascade-update related
 *    leads when the status changes).
 *  - upload / delete property images, stored in the `property-photos`
 *    Supabase Storage bucket under the path
 *       <agency_id>/<property_id>/<uuid>-<safe-filename>
 */

import { createClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import type { Database, PropertyStatus } from "@/lib/database.types"

function makeServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Missing Supabase env vars")
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
])

function safeFileName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 100)
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type PropertyTypeInput =
  | "house"
  | "apartment"
  | "townhouse"
  | "vacant_land"
  | "commercial"
  | "industrial"
  | "farm"
  | "other"

export interface PropertyInput {
  agencyId: string
  title: string
  description: string | null
  propertyType: PropertyTypeInput
  status: PropertyStatus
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
  facebookMarketplaceId: string | null
  externalUrl: string | null
}

// ---------------------------------------------------------------------------
// Property CRUD
// ---------------------------------------------------------------------------
export async function createProperty(input: PropertyInput) {
  const supabase = makeServiceClient()
  const { data, error } = await supabase
    .from("properties")
    .insert({
      agency_id: input.agencyId,
      title: input.title,
      description: input.description,
      property_type: input.propertyType,
      status: input.status,
      price: input.price,
      price_negotiable: input.priceNegotiable,
      rates_and_taxes: input.ratesAndTaxes,
      levies: input.levies,
      address_line1: input.addressLine1,
      address_line2: input.addressLine2,
      suburb: input.suburb,
      city: input.city,
      province: input.province,
      postal_code: input.postalCode,
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms,
      garages: input.garages,
      floor_area_sqm: input.floorAreaSqm,
      erf_size_sqm: input.erfSizeSqm,
      features: input.features,
      property24_id: input.property24Id,
      privateproperty_id: input.privatepropertyId,
      facebook_marketplace_id: input.facebookMarketplaceId,
      external_url: input.externalUrl,
    } as never)
    .select("id")
    .single<{ id: string }>()

  if (error || !data) {
    logger.error({ err: error, title: input.title }, "property: create failed")
    return { ok: false as const, error: error?.message ?? "Failed to create property" }
  }
  revalidatePath("/admin/properties")
  revalidatePath("/dashboard/properties")
  return { ok: true as const, id: data.id }
}

export async function updateProperty(
  propertyId: string,
  input: Partial<PropertyInput> & { agencyId: string },
) {
  const supabase = makeServiceClient()
  const { data: existing, error: lookupError } = await supabase
    .from("properties")
    .select("id, status, agency_id")
    .eq("id", propertyId)
    .maybeSingle<{ id: string; status: string; agency_id: string }>()
  if (lookupError || !existing) {
    return { ok: false as const, error: lookupError?.message ?? "Property not found" }
  }
  if (existing.agency_id !== input.agencyId) {
    return { ok: false as const, error: "Property not found" }
  }

  const patch: Record<string, unknown> = {}
  if (input.title !== undefined) patch.title = input.title
  if (input.description !== undefined) patch.description = input.description
  if (input.propertyType !== undefined) patch.property_type = input.propertyType
  if (input.status !== undefined) patch.status = input.status
  if (input.price !== undefined) patch.price = input.price
  if (input.priceNegotiable !== undefined) patch.price_negotiable = input.priceNegotiable
  if (input.ratesAndTaxes !== undefined) patch.rates_and_taxes = input.ratesAndTaxes
  if (input.levies !== undefined) patch.levies = input.levies
  if (input.addressLine1 !== undefined) patch.address_line1 = input.addressLine1
  if (input.addressLine2 !== undefined) patch.address_line2 = input.addressLine2
  if (input.suburb !== undefined) patch.suburb = input.suburb
  if (input.city !== undefined) patch.city = input.city
  if (input.province !== undefined) patch.province = input.province
  if (input.postalCode !== undefined) patch.postal_code = input.postalCode
  if (input.bedrooms !== undefined) patch.bedrooms = input.bedrooms
  if (input.bathrooms !== undefined) patch.bathrooms = input.bathrooms
  if (input.garages !== undefined) patch.garages = input.garages
  if (input.floorAreaSqm !== undefined) patch.floor_area_sqm = input.floorAreaSqm
  if (input.erfSizeSqm !== undefined) patch.erf_size_sqm = input.erfSizeSqm

  if (input.features !== undefined) patch.features = input.features
  if (input.property24Id !== undefined) patch.property24_id = input.property24Id
  if (input.privatepropertyId !== undefined) patch.privateproperty_id = input.privatepropertyId
  if (input.facebookMarketplaceId !== undefined)
    patch.facebook_marketplace_id = input.facebookMarketplaceId
  if (input.externalUrl !== undefined) patch.external_url = input.externalUrl

  const { error: updateError } = await supabase
    .from("properties")
    .update(patch as never)
    .eq("id", propertyId)
  if (updateError) {
    logger.error({ err: updateError, propertyId }, "property: update failed")
    return { ok: false as const, error: updateError.message }
  }

  // Cascade: if the status changed, update every still-open lead that
  // is linked to this property and append a system interaction.
  if (input.status && input.status !== existing.status) {
    const { error: rpcError } = await supabase.rpc(
      "cascade_property_status_change",
      {
        p_property_id: propertyId,
        p_new_status: input.status,
        p_old_status: existing.status,
      } as never,
    )
    if (rpcError) {
      logger.warn(
        { err: rpcError, propertyId },
        "property: status cascade failed",
      )
    } else {
      logger.info(
        { propertyId, from: existing.status, to: input.status },
        "property: status cascaded to leads",
      )
    }
  }

  revalidatePath("/admin/properties")
  revalidatePath(`/admin/properties/${propertyId}`)
  revalidatePath("/dashboard/properties")
  revalidatePath("/dashboard/leads")
  return { ok: true as const }
}

export async function deleteProperty(propertyId: string, agencyId: string) {
  const supabase = makeServiceClient()
  const { data: existing } = await supabase
    .from("properties")
    .select("id, agency_id")
    .eq("id", propertyId)
    .maybeSingle<{ id: string; agency_id: string }>()
  if (!existing || existing.agency_id !== agencyId) {
    return { ok: false as const, error: "Property not found" }
  }
  const { error } = await supabase.from("properties").delete().eq("id", propertyId)
  if (error) {
    logger.error({ err: error, propertyId }, "property: delete failed")
    return { ok: false as const, error: error.message }
  }
  revalidatePath("/admin/properties")
  return { ok: true as const }
}

// ---------------------------------------------------------------------------
// Image upload / delete
// ---------------------------------------------------------------------------
export async function uploadPropertyImage(args: {
  agencyId: string
  propertyId: string
  file: File
  isCover?: boolean
}) {
  if (!ALLOWED_IMAGE_MIME.has(args.file.type)) {
    return { ok: false as const, error: `Unsupported image type: ${args.file.type}` }
  }
  if (args.file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false as const,
      error: `Image is too large (${(args.file.size / 1024 / 1024).toFixed(1)} MB, max 15 MB).`,
    }
  }
  const supabase = makeServiceClient()
  const path = `${args.agencyId}/${args.propertyId}/${crypto.randomUUID()}-${safeFileName(args.file.name)}`

  const { error: upErr } = await supabase.storage
    .from("property-photos")
    .upload(path, args.file, { contentType: args.file.type, upsert: false })
  if (upErr) {
    logger.error({ err: upErr, path }, "property: image upload failed")
    return { ok: false as const, error: upErr.message }
  }

  const { data: last } = await supabase
    .from("property_images")
    .select("position")
    .eq("property_id", args.propertyId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle<{ position: number }>()
  const position = (last?.position ?? -1) + 1

  if (args.isCover) {
    await supabase
      .from("property_images")
      .update({ is_cover: false } as never)
      .eq("property_id", args.propertyId)
      .eq("is_cover", true)
  }

  const { data: row, error: insErr } = await supabase
    .from("property_images")
    .insert({
      agency_id: args.agencyId,
      property_id: args.propertyId,
      storage_path: path,
      file_name: args.file.name,
      file_size_bytes: args.file.size,
      mime_type: args.file.type,
      position,
      is_cover: args.isCover === true,
    } as never)
    .select("id, storage_path")
    .single<{ id: string; storage_path: string }>()
  if (insErr || !row) {
    logger.error({ err: insErr, path }, "property: image metadata insert failed")
    await supabase.storage.from("property-photos").remove([path])
    return { ok: false as const, error: insErr?.message ?? "Failed to save image metadata" }
  }

  revalidatePath(`/admin/properties/${args.propertyId}`)
  return { ok: true as const, id: row.id, path: row.storage_path }
}

export async function deletePropertyImage(args: {
  agencyId: string
  propertyId: string
  imageId: string
}) {
  const supabase = makeServiceClient()
  const { data: img, error: lookupErr } = await supabase
    .from("property_images")
    .select("id, storage_path, agency_id, property_id")
    .eq("id", args.imageId)
    .maybeSingle<{ id: string; storage_path: string; agency_id: string; property_id: string }>()
  if (lookupErr || !img) {
    return { ok: false as const, error: lookupErr?.message ?? "Image not found" }
  }
  if (img.agency_id !== args.agencyId || img.property_id !== args.propertyId) {
    return { ok: false as const, error: "Image not found" }
  }
  await supabase.storage.from("property-photos").remove([img.storage_path])
  const { error } = await supabase.from("property_images").delete().eq("id", args.imageId)
  if (error) {
    return { ok: false as const, error: error.message }
  }
  revalidatePath(`/admin/properties/${args.propertyId}`)
  return { ok: true as const }
}

export async function setCoverImage(args: {
  agencyId: string
  propertyId: string
  imageId: string
}) {
  const supabase = makeServiceClient()
  await supabase
    .from("property_images")
    .update({ is_cover: false } as never)
    .eq("property_id", args.propertyId)
    .eq("is_cover", true)
  const { error } = await supabase
    .from("property_images")
    .update({ is_cover: true } as never)
    .eq("id", args.imageId)
    .eq("agency_id", args.agencyId)
  if (error) {
    return { ok: false as const, error: error.message }
  }
  revalidatePath(`/admin/properties/${args.propertyId}`)
  return { ok: true as const }
}

export async function getPropertyImageSignedUrl(path: string, expiresInSec = 3600) {
  const supabase = makeServiceClient()
  const { data, error } = await supabase.storage
    .from("property-photos")
    .createSignedUrl(path, expiresInSec)
  if (error || !data) return null
  return data.signedUrl
}
