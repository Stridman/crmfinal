-- ============================================================================
-- CRMprop — Compliance module
-- Run AFTER 01_schema.sql, 02_rls.sql, 03_webhook_secret.sql, 04_ai_columns.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Marketing-consent flags on leads (POPIA preferences)
-- ---------------------------------------------------------------------------
alter table public.leads
  add column if not exists marketing_consent_whatsapp boolean not null default false,
  add column if not exists marketing_consent_email    boolean not null default false,
  add column if not exists marketing_consent_sms      boolean not null default false,
  add column if not exists marketing_consent_updated_at timestamptz;

-- The fica-documents table already exists. We add the storage policies for
-- the bucket here so the compliance module is self-contained.  The bucket
-- itself was created in 02_rls.sql; if it's missing for any reason,
-- create it now.
insert into storage.buckets (id, name, public)
values ('fica-documents', 'fica-documents', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Audit log of every consent change (required by POPIA Section 14)
-- ---------------------------------------------------------------------------
create table if not exists public.consent_audit_log (
  id           uuid primary key default uuid_generate_v4(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  lead_id      uuid not null references public.leads(id) on delete cascade,
  channel      text not null check (channel in ('whatsapp', 'email', 'sms', 'popia_general')),
  granted      boolean not null,
  changed_by   text,                                 -- 'lead', 'agent:<uuid>', 'system'
  source_ip    inet,
  user_agent   text,
  occurred_at  timestamptz not null default now()
);

create index if not exists idx_consent_audit_lead
  on public.consent_audit_log (lead_id, occurred_at desc);

alter table public.consent_audit_log enable row level security;

-- Agents can view their own agency's audit log
drop policy if exists "consent_audit_select_same_agency" on public.consent_audit_log;
create policy "consent_audit_select_same_agency"
  on public.consent_audit_log for select
  using (agency_id = public.current_agency_id());

-- Inserts happen via the service-role client (server actions), which
-- bypasses RLS, so no INSERT policy is needed for the agent role.

-- ---------------------------------------------------------------------------
-- 3. Stricter storage policies for the fica-documents bucket.
--    - Read/write only by the agency that owns the document.
--    - File names MUST follow the convention
--         <agency_id>/<lead_id or agent_id>/<uuid>-<filename>
--      so the RLS check can extract the agency id from the path.
-- ---------------------------------------------------------------------------

-- Drop the existing policies (created in 02_rls.sql) so we can replace
-- them with the stricter versions.
drop policy if exists "fica_storage_select"  on storage.objects;
drop policy if exists "fica_storage_insert"  on storage.objects;
drop policy if exists "fica_storage_update"  on storage.objects;
drop policy if exists "fica_storage_delete"  on storage.objects;

create policy "fica_storage_select"
  on storage.objects for select
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

create policy "fica_storage_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

create policy "fica_storage_update"
  on storage.objects for update
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

create policy "fica_storage_delete"
  on storage.objects for delete
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );
