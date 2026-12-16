-- Emulsion · initial schema
--
-- One photo per person per day. That photo is visible on every shelf (friend
-- circle) its author belongs to; visibility is decided by "do we share a
-- shelf?" rather than by copying the entry into each shelf.

create extension if not exists pgcrypto with schema extensions;

-- ── People ──────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  monogram char(2) not null check (monogram ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now()
);

-- ── Shelves (private friend circles) ───────────────────────────────────────
create or replace function public.new_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 8 characters, no 0/O/1/I so codes survive being read aloud.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 32) + 1, 1), '')
  from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) as i;
$$;

create table public.shelves (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text unique not null default public.new_invite_code(),
  timezone text not null default 'America/New_York',
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table public.shelf_members (
  shelf_id uuid references public.shelves on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (shelf_id, user_id)
);
create index shelf_members_user_idx on public.shelf_members (user_id);

-- The daily "SHUTTER OPEN" window for each shelf. Written by the scheduler.
create table public.daily_calls (
  id uuid primary key default gen_random_uuid(),
  shelf_id uuid not null references public.shelves on delete cascade,
  call_date date not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  unique (shelf_id, call_date),
  check (closes_at > opens_at)
);

-- ── Entries (the daily spine) ──────────────────────────────────────────────
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  -- The author's local calendar date when they shot it (not the server's UTC date).
  entry_date date not null,
  shot_at timestamptz not null,
  cutout_path text,                 -- transparent WebP in the `film` bucket; null = full frame only
  frame_path text not null,         -- downscaled full frame in the `film` bucket
  swatches jsonb not null check (jsonb_typeof(swatches) = 'array' and jsonb_array_length(swatches) = 4),
  film_stock text not null,
  graded boolean not null default false,
  location_label text,
  exif_summary text,
  created_at timestamptz not null default now(),
  unique (user_id, entry_date),
  check (entry_date between (shot_at at time zone 'UTC')::date - 1 and (shot_at at time zone 'UTC')::date + 1)
);
create index entries_date_idx on public.entries (entry_date desc);

-- ── Torn-off tickets → personal scrapbook ──────────────────────────────────
create table public.ticket_collections (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries on delete cascade,
  collector_id uuid not null references public.profiles on delete cascade,
  stamp_label text not null default 'COLLECTED' check (stamp_label in ('COLLECTED', 'FAV', 'SAME')),
  created_at timestamptz not null default now(),
  unique (entry_id, collector_id)
);
create index ticket_collections_collector_idx on public.ticket_collections (collector_id);

-- ── Safety ─────────────────────────────────────────────────────────────────
create table public.blocks (
  blocker_id uuid references public.profiles on delete cascade,
  blocked_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles on delete cascade,
  entry_id uuid references public.entries on delete set null,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);

-- ── Visibility helpers ─────────────────────────────────────────────────────
-- SECURITY DEFINER so policies can consult shelf_members without recursing
-- into shelf_members' own policy.
create or replace function public.is_shelf_member(shelf uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shelf_members
    where shelf_id = shelf and user_id = (select auth.uid())
  );
$$;

create or replace function public.shares_shelf(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shelf_members mine
    join public.shelf_members theirs on theirs.shelf_id = mine.shelf_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  )
  and not exists (
    select 1 from public.blocks
    where (blocker_id = (select auth.uid()) and blocked_id = other)
       or (blocker_id = other and blocked_id = (select auth.uid()))
  );
$$;

create or replace function public.can_see_entry(entry uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.entries e
    where e.id = entry
      and (e.user_id = (select auth.uid()) or public.shares_shelf(e.user_id))
  );
$$;

-- ── Shelf RPCs ─────────────────────────────────────────────────────────────
create or replace function public.create_shelf(shelf_name text, tz text default 'America/New_York')
returns public.shelves
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shelves;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  insert into public.shelves (name, timezone, created_by)
  values (shelf_name, tz, (select auth.uid()))
  returning * into s;
  insert into public.shelf_members (shelf_id, user_id) values (s.id, (select auth.uid()));
  return s;
end;
$$;

create or replace function public.join_shelf(code text)
returns public.shelves
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shelves;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  select * into s from public.shelves where invite_code = upper(trim(code));
  if not found then
    raise exception 'no shelf with that code';
  end if;
  if (select count(*) from public.shelf_members where shelf_id = s.id) >= 12 then
    raise exception 'this shelf is full';
  end if;
  insert into public.shelf_members (shelf_id, user_id)
  values (s.id, (select auth.uid()))
  on conflict do nothing;
  return s;
end;
$$;

revoke execute on function public.create_shelf(text, text) from anon, public;
revoke execute on function public.join_shelf(text) from anon, public;
grant execute on function public.create_shelf(text, text) to authenticated;
grant execute on function public.join_shelf(text) to authenticated;

-- ── Row-level security ─────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.shelves enable row level security;
alter table public.shelf_members enable row level security;
alter table public.daily_calls enable row level security;
alter table public.entries enable row level security;
alter table public.ticket_collections enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

create policy "see yourself and shelf-mates" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.shares_shelf(id));
create policy "create your profile" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "edit your profile" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see their shelves" on public.shelves
  for select to authenticated using (public.is_shelf_member(id));
create policy "members rename their shelves" on public.shelves
  for update to authenticated using (public.is_shelf_member(id)) with check (public.is_shelf_member(id));

create policy "members see the member list" on public.shelf_members
  for select to authenticated using (public.is_shelf_member(shelf_id));
create policy "leave a shelf" on public.shelf_members
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "members see the daily call" on public.daily_calls
  for select to authenticated using (public.is_shelf_member(shelf_id));

create policy "see your own and shelf-mates' entries" on public.entries
  for select to authenticated using (user_id = (select auth.uid()) or public.shares_shelf(user_id));
create policy "bind your own entry" on public.entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "edit your own entry" on public.entries
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete your own entry" on public.entries
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "see tickets on entries you can see" on public.ticket_collections
  for select to authenticated using (collector_id = (select auth.uid()) or public.can_see_entry(entry_id));
create policy "tear off a friend's ticket" on public.ticket_collections
  for insert to authenticated with check (
    collector_id = (select auth.uid())
    and public.can_see_entry(entry_id)
    and not exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))
  );
create policy "un-collect" on public.ticket_collections
  for delete to authenticated using (collector_id = (select auth.uid()));

create policy "manage your blocks" on public.blocks
  for all to authenticated using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));

create policy "file a report" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));

-- ── Storage: private `film` bucket, files under <user_id>/... ──────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('film', 'film', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "upload to your own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'film' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "replace your own files" on storage.objects
  for update to authenticated
  using (bucket_id = 'film' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete your own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'film' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "read your own and shelf-mates' film" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'film'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.shares_shelf(((storage.foldername(name))[1])::uuid)
    )
  );

-- ── Realtime: new spines appear live on friends' shelves ───────────────────
alter publication supabase_realtime add table public.entries, public.ticket_collections;
