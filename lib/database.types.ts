/**
 * Database type definitions for CRMprop.
 * In production, run:
 *   supabase gen types typescript --project-id <id> > lib/database.types.ts
 * to auto-generate this file. The hand-written version below mirrors the SQL
 * schema in `supabase/01_schema.sql` and `supabase/02_rls.sql`.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

// ---------------------------------------------------------------------------
// Enum types
// ---------------------------------------------------------------------------
export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "viewing"
  | "offer"
  | "converted"
  | "lost"
  | "unqualified"

export type LeadSource =
  | "website"
  | "property24"
  | "privateproperty"
  | "facebook"
  | "instagram"
  | "whatsapp"
  | "referral"
  | "walk_in"
  | "other"

export type PopiaConsentStatus =
  | "not_requested"
  | "pending"
  | "granted"
  | "declined"
  | "withdrawn"

export type FicaDocumentStatus =
  | "not_required"
  | "requested"
  | "received"
  | "verified"
  | "rejected"

export type FicaDocumentType =
  | "id_document"
  | "passport"
  | "proof_of_address"
  | "payslip"
  | "bank_statement"
  | "ita"
  | "irp5"
  | "company_docs"
  | "other"

export type PropertyStatus =
  | "draft"
  | "active"
  | "under_offer"
  | "sold"
  | "let"
  | "withdrawn"

export type PropertyType =
  | "house"
  | "apartment"
  | "townhouse"
  | "vacant_land"
  | "commercial"
  | "industrial"
  | "farm"
  | "other"

export type InteractionChannel =
  | "email"
  | "whatsapp"
  | "sms"
  | "phone_call"
  | "in_person"
  | "system"

export type InteractionDirection = "inbound" | "outbound"

export type AgentRole = "owner" | "manager" | "agent"

// ---------------------------------------------------------------------------
// Row types
// ---------------------------------------------------------------------------
export interface Agency {
  id: string
  name: string
  registration_no: string | null
  ffc_number: string | null
  vat_number: string | null
  contact_email: string | null
  contact_phone: string | null
  address: string | null
  logo_url: string | null
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  agency_id: string
  full_name: string
  email: string
  phone: string | null
  role: AgentRole
  avatar_url: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Agent {
  id: string
  agency_id: string
  profile_id: string | null
  full_name: string
  email: string | null
  phone: string | null
  role: AgentRole
  eaab_number: string | null
  ffc_registered: boolean
  commission_pct: number | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Lead {
  id: string
  agency_id: string
  assigned_agent_id: string | null
  full_name: string
  email: string | null
  phone: string | null
  whatsapp_number: string | null
  status: LeadStatus
  source: LeadSource
  budget_min: number | null
  budget_max: number | null
  preferred_areas: string[] | null
  property_type_interest: PropertyType | null
  popia_consent_status: PopiaConsentStatus
  popia_consent_at: string | null
  popia_consent_ip: string | null
  popia_consent_version: string | null
  fica_status: FicaDocumentStatus
  notes: string | null
  tags: string[]
  created_at: string
  updated_at: string
}

export interface FicaDocument {
  id: string
  agency_id: string
  lead_id: string | null
  agent_id: string | null
  document_type: FicaDocumentType
  status: FicaDocumentStatus
  file_url: string | null
  file_name: string | null
  file_size_bytes: number | null
  mime_type: string | null
  notes: string | null
  uploaded_at: string | null
  verified_at: string | null
  verified_by: string | null
  created_at: string
  updated_at: string
}

export interface Property {
  id: string
  agency_id: string
  listed_by_agent_id: string | null
  title: string
  description: string | null
  property_type: PropertyType
  status: PropertyStatus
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
  country: string
  latitude: number | null
  longitude: number | null
  bedrooms: number | null
  bathrooms: number | null
  garages: number | null
  floor_area_sqm: number | null
  erf_size_sqm: number | null
  features: string[]
  property24_id: string | null
  privateproperty_id: string | null
  facebook_marketplace_id: string | null
  external_url: string | null
  created_at: string
  updated_at: string
}

export interface Interaction {
  id: string
  agency_id: string
  lead_id: string | null
  property_id: string | null
  agent_id: string | null
  channel: InteractionChannel
  direction: InteractionDirection
  subject: string | null
  body: string | null
  external_id: string | null
  from_address: string | null
  to_address: string | null
  occurred_at: string
  metadata: Json
  created_at: string
}

// ---------------------------------------------------------------------------
// Database shape used by supabase-js
// ---------------------------------------------------------------------------
export interface Database {
  public: {
    Tables: {
      agencies: { Row: Agency; Insert: Partial<Agency> & { name: string }; Update: Partial<Agency> }
      profiles: { Row: Profile; Insert: Partial<Profile> & { id: string; agency_id: string; full_name: string; email: string }; Update: Partial<Profile> }
      agents: { Row: Agent; Insert: Partial<Agent> & { agency_id: string; full_name: string }; Update: Partial<Agent> }
      leads: { Row: Lead; Insert: Partial<Lead> & { agency_id: string; full_name: string }; Update: Partial<Lead> }
      fica_documents: { Row: FicaDocument; Insert: Partial<FicaDocument> & { agency_id: string; document_type: FicaDocumentType }; Update: Partial<FicaDocument> }
      properties: { Row: Property; Insert: Partial<Property> & { agency_id: string; title: string; price: number }; Update: Partial<Property> }
      interactions: { Row: Interaction; Insert: Partial<Interaction> & { agency_id: string; channel: InteractionChannel }; Update: Partial<Interaction> }
    }
    Views: {
      v_leads_with_agent: { Row: Lead & { assigned_agent_name: string | null; assigned_agent_email: string | null } }
    }
    Enums: {
      lead_status: LeadStatus
      lead_source: LeadSource
      popia_consent_status: PopiaConsentStatus
      fica_document_status: FicaDocumentStatus
      fica_document_type: FicaDocumentType
      property_status: PropertyStatus
      property_type: PropertyType
      interaction_channel: InteractionChannel
      interaction_direction: InteractionDirection
      agent_role: AgentRole
    }
    Functions: {
      current_agency_id: { Args: Record<string, never>; Returns: string | null }
      current_agent_id:  { Args: Record<string, never>; Returns: string | null }
    }
  }
}
