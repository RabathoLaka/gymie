-- Run once, after duo.sql. Each account has one active receiving phone.
begin;
create table public.gymie_duo_push (
  user_id uuid primary key references public.gymie_duo_members(user_id) on delete cascade,
  endpoint text unique not null check (length(endpoint) between 30 and 2048 and
    endpoint ~ '^https://(web[.]push[.]apple[.]com/|fcm[.]googleapis[.]com/(fcm/send/|wp/)|updates[.]push[.]services[.]mozilla[.]com/wpush/v[0-9]+/)[A-Za-z0-9_=:.-]+$'),
  p256dh text not null check (p256dh ~ '^[a-zA-Z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[a-zA-Z0-9_-]{22}$'),
  times time[] not null check (cardinality(times) between 1 and 8),
  days integer[] not null check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]),
  last_claim timestamp
);
alter table public.gymie_duo_push enable row level security;
revoke all on public.gymie_duo_push from public, anon, authenticated;
grant select, delete on public.gymie_duo_push to authenticated;
grant insert(user_id,endpoint,p256dh,auth_key,times,days),
      update(user_id,endpoint,p256dh,auth_key,times,days) on public.gymie_duo_push to authenticated;
grant select, update, delete on public.gymie_duo_push to service_role;
create policy gymie_push_owner on public.gymie_duo_push for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and user_id in (select user_id from public.gymie_duo_members));

-- Atomic claim prevents duplicate deliveries if two cron invocations overlap.
create function public.gymie_claim_reminders()
returns table (user_id uuid, endpoint text, p256dh text, auth_key text)
language sql volatile security invoker set search_path = '' as $$
  with local_clock as (
    select date_trunc('minute', now() at time zone 'Africa/Johannesburg') as tick
  )
  update public.gymie_duo_push p set last_claim = t.tick
  from local_clock t
  where t.tick::time = any(p.times)
    and (extract(isodow from t.tick)::int - 1) = any(p.days)
    and p.last_claim is distinct from t.tick
  returning p.user_id, p.endpoint, p.p256dh, p.auth_key;
$$;
revoke execute on function public.gymie_claim_reminders() from public, anon, authenticated;
grant execute on function public.gymie_claim_reminders() to service_role;
commit;
