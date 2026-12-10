-- Boondock Power: new tables only, all named bp_. Does not touch any 75 Hard or Road Ready table.
-- Who can use it: the same household as Road Ready (anyone in rr_members). Join once through Road Ready.
create or replace function public.bp_is_member() returns boolean language sql stable security definer set search_path = public as $$ select public.rr_is_member(); $$;
revoke all on function public.bp_is_member() from public, anon;
grant execute on function public.bp_is_member() to authenticated;

-- One table for everything: the rig, devices (loads), system settings, planned/bought parts, wiring runs.
create table if not exists public.bp_items (
  id uuid primary key default gen_random_uuid(),
  env text not null default 'test' check (env in ('test','prod')),
  kind text not null,
  position double precision not null default 0,
  title text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists bp_items_env_kind on public.bp_items(env, kind);
alter table public.bp_items enable row level security;
drop policy if exists bp_items_select on public.bp_items;
drop policy if exists bp_items_insert on public.bp_items;
drop policy if exists bp_items_update on public.bp_items;
drop policy if exists bp_items_delete on public.bp_items;
create policy bp_items_select on public.bp_items for select to authenticated using (public.bp_is_member());
create policy bp_items_insert on public.bp_items for insert to authenticated with check (public.bp_is_member());
create policy bp_items_update on public.bp_items for update to authenticated using (public.bp_is_member()) with check (public.bp_is_member());
create policy bp_items_delete on public.bp_items for delete to authenticated using (public.bp_is_member());
drop trigger if exists bp_items_touch on public.bp_items;
create trigger bp_items_touch before update on public.bp_items for each row execute function public.rr_touch();
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bp_items') then
    alter publication supabase_realtime add table public.bp_items;
  end if;
end $$;
