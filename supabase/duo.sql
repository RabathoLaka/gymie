-- Run once in a dedicated Supabase project. Only an administrator can assign pairs.
begin;

create table public.gymie_duo_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pair_id uuid not null,
  slot text not null check (slot in ('male','female')),
  unique (pair_id, slot),
  unique (pair_id, user_id, slot)
);

create table public.gymie_duo_scores (
  user_id uuid primary key,
  pair_id uuid not null,
  slot text not null,
  sessions integer not null check (sessions between 0 and 1000000),
  volume_kg bigint not null check (volume_kg between 0 and 100000000000),
  week_start date not null,
  points integer not null check (points between 0 and 900),
  foreign key (pair_id, user_id, slot)
    references public.gymie_duo_members(pair_id, user_id, slot) on delete cascade
);

create table public.gymie_duo_photos (
  id uuid primary key,
  user_id uuid not null,
  pair_id uuid not null,
  slot text not null,
  caption text not null check (char_length(caption) <= 120),
  created_at timestamptz not null default now(),
  removed boolean not null default false check (not removed or caption = ''),
  foreign key (pair_id, user_id, slot)
    references public.gymie_duo_members(pair_id, user_id, slot) on delete cascade
);
create index gymie_duo_feed on public.gymie_duo_photos (pair_id, created_at desc) where not removed;

alter table public.gymie_duo_members enable row level security;
alter table public.gymie_duo_scores enable row level security;
alter table public.gymie_duo_photos enable row level security;
revoke all on public.gymie_duo_members, public.gymie_duo_scores, public.gymie_duo_photos
  from public, anon, authenticated;
grant select on public.gymie_duo_members, public.gymie_duo_scores, public.gymie_duo_photos to authenticated;
grant insert, update on public.gymie_duo_scores to authenticated;
grant insert (id,user_id,pair_id,slot,caption), update (removed,caption) on public.gymie_duo_photos to authenticated;

create policy gymie_my_membership on public.gymie_duo_members for select to authenticated
  using (user_id = (select auth.uid()));

-- The membership table exposes only the signed-in user's own row.
create policy gymie_read_scores on public.gymie_duo_scores for select to authenticated
  using (pair_id in (select pair_id from public.gymie_duo_members));
create policy gymie_create_score on public.gymie_duo_scores for insert to authenticated
  with check (user_id = (select auth.uid()) and pair_id in (select pair_id from public.gymie_duo_members));
create policy gymie_update_score on public.gymie_duo_scores for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and pair_id in (select pair_id from public.gymie_duo_members));

create policy gymie_read_photos on public.gymie_duo_photos for select to authenticated
  using (pair_id in (select pair_id from public.gymie_duo_members));
create policy gymie_create_photo on public.gymie_duo_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and pair_id in (select pair_id from public.gymie_duo_members));
-- Tombstones let authorised subscribers drop the image without broadcasting DELETE events.
create policy gymie_remove_photo on public.gymie_duo_photos for update to authenticated
  using (user_id = (select auth.uid()) and not removed)
  with check (user_id = (select auth.uid()) and removed and caption = '');

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('gymie-duo','gymie-duo',false,1048576,array['image/jpeg']);

-- Every object is <pair UUID>/<owner UUID>/<photo UUID>.jpg. No overwrite or public links.
create policy gymie_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'gymie-duo' and exists (
    select 1 from public.gymie_duo_members m
    where name ~ ('^' || m.pair_id || '/' || m.user_id ||
      '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$')
  )
);
create policy gymie_download on storage.objects for select to authenticated using (
  bucket_id = 'gymie-duo' and (
    exists (select 1 from public.gymie_duo_members m
      where name like m.pair_id || '/' || m.user_id || '/%')
    or exists (select 1 from public.gymie_duo_photos p
      where not p.removed and name = p.pair_id || '/' || p.user_id || '/' || p.id || '.jpg')
  )
);
create policy gymie_delete on storage.objects for delete to authenticated using (
  bucket_id = 'gymie-duo' and exists (select 1 from public.gymie_duo_members m
    where name like m.pair_id || '/' || m.user_id || '/%')
);

alter publication supabase_realtime add table public.gymie_duo_scores, public.gymie_duo_photos;
commit;
