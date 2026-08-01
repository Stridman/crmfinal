-- ============================================================================
-- CRMprop — South African Real Estate CRM
-- Supabase / PostgreSQL schema with Row Level Security (RLS)
-- Part 1: Extensions, enums, tables, indexes
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Extensions
-- ---------------------------------------------------------------------------
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Enumerated types
-- ---------------------------------------------------------------------------
do $$ begin
  create type lead_status as enum (
    'new', 'contacted', 'qualified', 'viewing', 'offer',
    'converted', 'lost', 'unqualified'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type lead_source as enum (
    'website', 'property24', 'privateproperty', 'facebook',
    'instagram', 'whatsapp', 'referral', 'walk_in', 'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type popia_consent_status as enum (
    'not_requested', 'pending', 'granted', 'declined', 'withdrawn'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type fica_document_status as enum (
    'not_required', 'requested', 'received', 'verified', 'rejected'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type fica_document_type as enum (
    'id_document', 'passport', 'proof_of_address', 'payslip',
    'bank_statement', 'ita', 'irp5', 'company_docs', 'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type property_status as enum (
    'draft', 'active', 'under_offer', 'sold', 'let', 'withdrawn'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type property_type as enum (
    'house', 'apartment', 'townhouse', 'vacant_land',
    'commercial', 'industrial', 'farm', 'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type interaction_channel as enum (
    'email', 'whatsapp', 'sms', 'phone_call', 'in_person', 'system'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type interaction_direction as enum ('inbound', 'outbound');
exception when duplicate_object then null; end $$;

do $$ begin
  create type agent_role as enum ('owner', 'manager', 'agent');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Core tables
-- ---------------------------------------------------------------------------

-- 2.1 Agencies
create table if not exists public.agencies (
  id            uuid primary key default uuid_generate_v4(),
  name          text not null,
  registration_no text,
  ffc_number    text,
  vat_number    text,
  contact_email text,
  contact_phone text,
  address       text,
  logo_url      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 2.2 Profiles
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  full_name   text not null,
  email       text not null,
  phone       text,
  role        agent_role not null default 'agent',
  avatar_url  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_profiles_agency on public.profiles(agency_id);

-- 2.3 Agents
create table if not exists public.agents (
  id              uuid primary key default uuid_generate_v4(),
  agency_id       uuid not null references public.agencies(id) on delete cascade,
  profile_id      uuid references public.profiles(id) on delete set null,
  full_name       text not null,
  email           text,
  phone           text,
  role            agent_role not null default 'agent',
  eaab_number     text,
  ffc_registered  boolean not null default false,
  commission_pct  numeric(5,2),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_agents_agency on public.agents(agency_id);

-- 2.4 Leads
create table if not exists public.leads (
  id                    uuid primary key default uuid_generate_v4(),
  agency_id             uuid not null references public.agencies(id) on delete cascade,
  assigned_agent_id     uuid references public.agents(id) on delete set null,
  full_name             text not null,
  email                 text,
  phone                 text,
  whatsapp_number       text,
  status                lead_status not null default 'new',
  source                lead_source not null default 'website',
  budget_min            numeric(14,2),
  budget_max            numeric(14,2),
  preferred_areas       text[],
  property_type_interest property_type,
  popia_consent_status  popia_consent_status not null default 'not_requested',
  popia_consent_at      timestamptz,
  popia_consent_ip      inet,
  popia_consent_version text,
  fica_status           fica_document_status not null default 'not_required',
  notes                 text,
  tags                  text[] default '{}',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists idx_leads_agency on public.leads(agency_id);
create index if not exists idx_leads_status on public.leads(agency_id, status);
create index if not exists idx_leads_agent  on public.leads(assigned_agent_id);
create index if not exists idx_leads_areas  on public.leads using gin (preferred_areas);

-- 2.5 FICA Documents
create table if not exists public.fica_documents (
  id              uuid primary key default uuid_generate_v4(),
  agency_id       uuid not null references public.agencies(id) on delete cascade,
  lead_id         uuid references public.leads(id) on delete cascade,
  agent_id        uuid references public.agents(id) on delete cascade,
  document_type   fica_document_type not null,
  status          fica_document_status not null default 'requested',
  file_url        text,
  file_name       text,
  file_size_bytes bigint,
  mime_type       text,
  notes           text,
  uploaded_at     timestamptz,
  verified_at     timestamptz,
  verified_by     uuid references public.agents(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ( (lead_id is not null)::int + (agent_id is not null)::int = 1 )
);
create index if not exists idx_fica_agency on public.fica_documents(agency_id);
create index if not exists idx_fica_lead   on public.fica_documents(lead_id);
create index if not exists idx_fica_agent  on public.fica_documents(agent_id);

-- 2.6 Properties
create table if not exists public.properties (
  id                uuid primary key default uuid_generate_v4(),
  agency_id         uuid not null references public.agencies(id) on delete cascade,
  listed_by_agent_id uuid references public.agents(id) on delete set null,
  title             text not null,
  description       text,
  property_type     property_type not null default 'house',
  status            property_status not null default 'draft',
  price             numeric(14,2) not null,
  price_negotiable  boolean not null default true,
  rates_and_taxes   numeric(14,2),
  levies            numeric(14,2),
  address_line1     text,
  address_line2     text,
  suburb            text,
  city              text,
  province          text,
  postal_code       text,
  country           text not null default 'South Africa',
  latitude          numeric(9,6),
  longitude         numeric(9,6),
  bedrooms          int,
  bathrooms         int,
  garages           int,
  floor_area_sqm    numeric(10,2),
  erf_size_sqm      numeric(10,2),
  features          text[] default '{}',
  property24_id     text,
  privateproperty_id text,
  facebook_marketplace_id text,
  external_url      text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists idx_properties_agency   on public.properties(agency_id);
create index if not exists idx_properties_status   on public.properties(agency_id, status);
create index if not exists idx_properties_city     on public.properties(agency_id, city);
create index if not exists idx_properties_price    on public.properties(agency_id, price);
create index if not exists idx_properties_features on public.properties using gin (features);

-- 2.7 Interactions
create table if not exists public.interactions (
  id              uuid primary key default uuid_generate_v4(),
  agency_id       uuid not null references public.agencies(id) on delete cascade,
  lead_id         uuid references public.leads(id) on delete cascade,
  property_id     uuid references public.properties(id) on delete set null,
  agent_id        uuid references public.agents(id) on delete set null,
  channel         interaction_channel not null,
  direction       interaction_direction not null default 'outbound',
  subject         text,
  body            text,
  external_id     text,
  from_address    text,
  to_address      text,
  occurred_at     timestamptz not null default now(),
  metadata        jsonb default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists idx_interactions_agency   on public.interactions(agency_id);
create index if not exists idx_interactions_lead     on public.interactions(lead_id, occurred_at desc);
create index if not exists idx_interactions_property on public.interactions(property_id);
create index if not exists idx_interactions_channel  on public.interactions(agency_id, channel);

-- ---------------------------------------------------------------------------
-- 3. updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['agencies','profiles','agents','leads','fica_documents','properties']
  loop
    execute format('drop trigger if exists trg_%I_set_updated_at on public.%I;', t, t);
    execute format('create trigger trg_%I_set_updated_at before update on public.%I for each row execute function public.set_updated_at();', t, t);
  end loop;
end $$;
