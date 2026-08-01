-- ============================================================================
-- Property Management module — image storage + property_image table
-- Run AFTER 01_schema.sql, 02_rls.sql, 03_webhook_secret.sql,
--      04_ai_columns.sql, 05_compliance.sql
-- ============================================================================

-- 1. property_images — multiple photos per property
create table if not exists public.property_images (
  id           uuid primary key default uuid_generate_v4(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  property_id  uuid not null references public.properties(id) on delete cascade,
  storage_path text not null,                    -- bucket-relative path
  file_name    text,
  file_size_bytes bigint,
  mime_type    text,
  position     int not null default 0,            -- sort order
  is_cover     boolean not null default false,    -- cover image flag
  uploaded_at  timestamptz not null default now()
);

create index if not exists idx_property_images_property
  on public.property_images (property_id, position);

alter table public.property_images enable row level security;

drop policy if exists "property_images_select" on public.property_images;
create policy "property_images_select"
  on public.property_images for select
  using (agency_id = public.current_agency_id());

drop policy if exists "property_images_insert" on public.property_images;
create policy "property_images_insert"
  on public.property_images for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "property_images_update" on public.property_images;
create policy "property_images_update"
  on public.property_images for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "property_images_delete" on public.property_images;
create policy "property_images_delete"
  on public.property_images for delete
  using (agency_id = public.current_agency_id());

-- 2. property-photos storage bucket
insert into storage.buckets (id, name, public)
values ('property-photos', 'property-photos', true)
on conflict (id) do nothing;

-- 3. Storage RLS — same agency-scoped pattern as the FICA bucket
drop policy if exists "property_photos_select" on storage.objects;
create policy "property_photos_select"
  on storage.objects for select
  using (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "property_photos_insert" on storage.objects;
create policy "property_photos_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "property_photos_update" on storage.objects;
create policy "property_photos_update"
  on storage.objects for update
  using (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "property_photos_delete" on storage.objects;
create policy "property_photos_delete"
  on storage.objects for delete
  using (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

-- 4. Helper RPC: when a property's status changes, cascade-update the
--    status of every lead that has an interaction linked to it AND is
--    still in an open pipeline stage.  We use a SECURITY DEFINER function
--    so the server action can run it via the service-role client
--    without tripping the "lost" status filter.
create or replace function public.cascade_property_status_change(
  p_property_id uuid,
  p_new_status  text,
  p_old_status  text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 1. Append a "status change" interaction for every lead tied to this
  --    property so their timeline reflects the new reality.
  insert into public.interactions (
    agency_id, lead_id, property_id, channel, direction,
    subject, body, metadata
  )
  select
    l.agency_id, l.id, p_property_id, 'system', 'inbound',
    'Property status changed: ' || p_old_status || ' → ' || p_new_status,
    null,
    jsonb_build_object(
      'event', 'property_status_change',
      'property_id', p_property_id,
      'from', p_old_status,
      'to', p_new_status
    )
  from public.leads l
  where l.agency_id = (select agency_id from public.properties where id = p_property_id)
    and l.id in (
      select distinct lead_id
      from public.interactions
      where property_id = p_property_id and lead_id is not null
    )
    and l.status not in ('converted', 'lost', 'unqualified');

  -- 2. Auto-update each still-open lead's status to follow the property.
  --    mapping:
  --      active          -> "qualified"
  --      under_offer      -> "offer"
  --      sold            -> "converted"  (the lead converted!)
  --      let             -> "converted"
  --      withdrawn/draft -> (no change — agent should manually archive leads)
  update public.leads l
  set status = case p_new_status
      when 'active'     then 'qualified'
      when 'under_offer' then 'offer'
      when 'sold'       then 'converted'
      when 'let'        then 'converted'
      else l.status
    end
  where l.id in (
    select distinct lead_id
    from public.interactions
    where property_id = p_property_id and lead_id is not null
  )
  and l.status not in ('converted', 'lost', 'unqualified');
end $$;
