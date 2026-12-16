-- Policy helpers live in a schema the REST API doesn't expose, so they can't
-- be called directly as RPCs.
create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.is_shelf_member(uuid) set schema private;
alter function public.shares_shelf(uuid) set schema private;
alter function public.can_see_entry(uuid) set schema private;

revoke execute on function private.is_shelf_member(uuid) from public, anon;
revoke execute on function private.shares_shelf(uuid) from public, anon;
revoke execute on function private.can_see_entry(uuid) from public, anon;
grant execute on function private.is_shelf_member(uuid) to authenticated;
grant execute on function private.shares_shelf(uuid) to authenticated;
grant execute on function private.can_see_entry(uuid) to authenticated;

-- can_see_entry calls shares_shelf by name; repoint it.
create or replace function private.can_see_entry(entry uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.entries e
    where e.id = entry
      and (e.user_id = (select auth.uid()) or private.shares_shelf(e.user_id))
  );
$$;

revoke execute on function public.new_invite_code() from public, anon, authenticated;
