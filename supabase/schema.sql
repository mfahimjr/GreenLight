-- GreenLight database. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Every table uses row-level security: a signed-in user can only see and change their own rows.

-- One row per user per app section (vehicles, active, goals, shops, drivers, remind, meta) and per vehicle photo (photo:<id>, photosrc:<id>).
create table if not exists public.user_data (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  key        text        not null check (char_length(key) between 1 and 40),
  value      jsonb       not null check (pg_column_size(value) < 1000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.user_data enable row level security;

drop policy if exists "user_data own rows" on public.user_data;
create policy "user_data own rows" on public.user_data
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- One row per AI photo check, for the monthly limit. Users can read and add their own rows,
-- but cannot change or delete them, so the limit can't be reset from the app.
create table if not exists public.photo_checks (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists photo_checks_user_month on public.photo_checks (user_id, created_at);
alter table public.photo_checks enable row level security;

drop policy if exists "photo_checks read own" on public.photo_checks;
create policy "photo_checks read own" on public.photo_checks
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "photo_checks add own" on public.photo_checks;
create policy "photo_checks add own" on public.photo_checks
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- Table permissions for signed-in users. Newer Supabase projects don't grant these by default.
-- Signed-out visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_data to authenticated;
grant select, insert on public.photo_checks to authenticated;

-- Email reminders. The page keeps upcoming dates in each user's 'remind' row. The daily cron job
-- (api/reminders.js) reads them through this function, which only answers to the cron secret,
-- so the server never needs the service-role key.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.app_secret (name text primary key, hash text not null);

create or replace function public.reminder_list(key text)
returns table (email text, car jsonb, remind jsonb)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.app_secret s
                 where s.name = 'cron' and s.hash = encode(sha256(convert_to(key, 'UTF8')), 'hex')) then
    raise exception 'not allowed';
  end if;
  return query
    -- car: the only vehicle's details when there is one (items name the vehicle when there are more),
    -- or the old per-car 'car' row for accounts not yet moved to 'vehicles'.
    select u.email::text,
           case when v.value is null then c.value
                when jsonb_typeof(v.value) = 'array' and jsonb_array_length(v.value) = 1 then v.value -> 0 -> 'car'
           end,
           r.value
    from public.user_data r
    join auth.users u on u.id = r.user_id
    left join public.user_data v on v.user_id = r.user_id and v.key = 'vehicles'
    left join public.user_data c on c.user_id = r.user_id and c.key = 'car'
    where r.key = 'remind'
      and coalesce((r.value ->> 'on')::boolean, true)
      and u.email_confirmed_at is not null;
end $$;
revoke all on function public.reminder_list(text) from public;
grant execute on function public.reminder_list(text) to anon;

-- Then, once, store the SHA-256 (hex) of the CRON_SECRET set on Vercel:
-- insert into private.app_secret (name, hash) values ('cron', '<sha256 of CRON_SECRET>')
--   on conflict (name) do update set hash = excluded.hash;

-- Photos of receipts, road tax and insurance: a private Storage bucket with one folder per user
-- (<user id>/<file id>.jpg). The page uploads and reads them as the signed-in user; nobody else can.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "files own folder read" on storage.objects;
create policy "files own folder read" on storage.objects
  for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "files own folder add" on storage.objects;
create policy "files own folder add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "files own folder delete" on storage.objects;
create policy "files own folder delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
