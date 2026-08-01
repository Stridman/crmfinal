-- ============================================================================
-- CRMprop — Part 2: Helper functions, RLS policies, storage, views
-- Run AFTER 01_schema.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 4. Helper: get the agency_id of the currently authenticated user.
-- ---------------------------------------------------------------------------
create or replace function public.current_agency_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select agency_id
  from public.profiles
  where id = auth.uid()
  limit 1;
$$;

create or replace function public.current_agent_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.agents
  where profile_id = auth.uid()
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.agencies       enable row level security;
alter table public.profiles       enable row level security;
alter table public.agents         enable row level security;
alter table public.leads          enable row level security;
alter table public.fica_documents enable row level security;
alter table public.properties     enable row level security;
alter table public.interactions   enable row level security;

-- 5.1 Agencies
drop policy if exists "agencies_select_own" on public.agencies;
create policy "agencies_select_own"
  on public.agencies for select
  using (id = public.current_agency_id());

drop policy if exists "agencies_update_own" on public.agencies;
create policy "agencies_update_own"
  on public.agencies for update
  using (id = public.current_agency_id())
  with check (id = public.current_agency_id());

-- 5.2 Profiles
drop policy if exists "profiles_select_same_agency" on public.profiles;
create policy "profiles_select_same_agency"
  on public.profiles for select
  using (agency_id = public.current_agency_id());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- 5.3 Agents
drop policy if exists "agents_select_same_agency" on public.agents;
create policy "agents_select_same_agency"
  on public.agents for select
  using (agency_id = public.current_agency_id());

drop policy if exists "agents_insert_same_agency" on public.agents;
create policy "agents_insert_same_agency"
  on public.agents for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "agents_update_same_agency" on public.agents;
create policy "agents_update_same_agency"
  on public.agents for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "agents_delete_same_agency" on public.agents;
create policy "agents_delete_same_agency"
  on public.agents for delete
  using (agency_id = public.current_agency_id());

-- 5.4 Leads
drop policy if exists "leads_select_same_agency" on public.leads;
create policy "leads_select_same_agency"
  on public.leads for select
  using (agency_id = public.current_agency_id());

drop policy if exists "leads_insert_same_agency" on public.leads;
create policy "leads_insert_same_agency"
  on public.leads for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "leads_update_same_agency" on public.leads;
create policy "leads_update_same_agency"
  on public.leads for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "leads_delete_same_agency" on public.leads;
create policy "leads_delete_same_agency"
  on public.leads for delete
  using (agency_id = public.current_agency_id());

-- 5.5 FICA Documents
drop policy if exists "fica_select_same_agency" on public.fica_documents;
create policy "fica_select_same_agency"
  on public.fica_documents for select
  using (agency_id = public.current_agency_id());

drop policy if exists "fica_insert_same_agency" on public.fica_documents;
create policy "fica_insert_same_agency"
  on public.fica_documents for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "fica_update_same_agency" on public.fica_documents;
create policy "fica_update_same_agency"
  on public.fica_documents for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "fica_delete_same_agency" on public.fica_documents;
create policy "fica_delete_same_agency"
  on public.fica_documents for delete
  using (agency_id = public.current_agency_id());

-- 5.6 Properties
drop policy if exists "properties_select_same_agency" on public.properties;
create policy "properties_select_same_agency"
  on public.properties for select
  using (agency_id = public.current_agency_id());

drop policy if exists "properties_insert_same_agency" on public.properties;
create policy "properties_insert_same_agency"
  on public.properties for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "properties_update_same_agency" on public.properties;
create policy "properties_update_same_agency"
  on public.properties for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "properties_delete_same_agency" on public.properties;
create policy "properties_delete_same_agency"
  on public.properties for delete
  using (agency_id = public.current_agency_id());

-- 5.7 Interactions
drop policy if exists "interactions_select_same_agency" on public.interactions;
create policy "interactions_select_same_agency"
  on public.interactions for select
  using (agency_id = public.current_agency_id());

drop policy if exists "interactions_insert_same_agency" on public.interactions;
create policy "interactions_insert_same_agency"
  on public.interactions for insert
  with check (agency_id = public.current_agency_id());

drop policy if exists "interactions_update_same_agency" on public.interactions;
create policy "interactions_update_same_agency"
  on public.interactions for update
  using (agency_id = public.current_agency_id())
  with check (agency_id = public.current_agency_id());

drop policy if exists "interactions_delete_same_agency" on public.interactions;
create policy "interactions_delete_same_agency"
  on public.interactions for delete
  using (agency_id = public.current_agency_id());

-- ---------------------------------------------------------------------------
-- 6. Storage bucket for FICA documents
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('fica-documents', 'fica-documents', false)
on conflict (id) do nothing;

drop policy if exists "fica_storage_select" on storage.objects;
create policy "fica_storage_select"
  on storage.objects for select
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "fica_storage_insert" on storage.objects;
create policy "fica_storage_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "fica_storage_update" on storage.objects;
create policy "fica_storage_update"
  on storage.objects for update
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

drop policy if exists "fica_storage_delete" on storage.objects;
create policy "fica_storage_delete"
  on storage.objects for delete
  using (
    bucket_id = 'fica-documents'
    and (storage.foldername(name))[1] = public.current_agency_id()::text
  );

-- ---------------------------------------------------------------------------
-- 7. Convenience view
-- ---------------------------------------------------------------------------
create or replace view public.v_leads_with_agent as
select
  l.*,
  a.full_name as assigned_agent_name,
  a.email     as assigned_agent_email
from public.leads l
left join public.agents a on a.id = l.assigned_agent_id;

-- ---------------------------------------------------------------------------
-- 8. Auto-create profile / agent on new auth.users sign-up
--    The new user's metadata should include:
--      { "full_name": "...", "agency_id": "<uuid>" }
--    For the first user of an agency, the application should first create
--    the agency row, then sign up the owner with that agency's id.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency_id uuid;
  v_full_name text;
begin
  v_agency_id := (new.raw_user_meta_data->>'agency_id')::uuid;
  v_full_name := coalesce(new.raw_user_meta_data->>'full_name', new.email);

  if v_agency_id is null then
    raise exception 'agency_id is required in user metadata';
  end if;

  insert into public.profiles (id, agency_id, full_name, email, role)
  values (new.id, v_agency_id, v_full_name, new.email, 'owner')
  on conflict (id) do nothing;

  insert into public.agents (agency_id, profile_id, full_name, email, role)
  values (v_agency_id, new.id, v_full_name, new.email, 'owner')
  on conflict do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- End of schema
-- ---------------------------------------------------------------------------
