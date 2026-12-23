-- Gymie Cloud Sync Schema (Supabase / PostgreSQL)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  sex text not null check (sex in ('male', 'female')),
  age int,
  height_cm numeric,
  weight_kg numeric,
  goal text,
  blood_type text,
  split_preset text,
  weekly_schedule jsonb default '[]'::jsonb,
  goals jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_slug text not null references public.profiles(slug) on delete cascade,
  session_date date not null default current_date,
  name text not null,
  duration_min int default 0,
  total_sets int default 0,
  total_volume_kg numeric default 0,
  exercises jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.daily_checkins (
  id uuid primary key default gen_random_uuid(),
  profile_slug text not null references public.profiles(slug) on delete cascade,
  checkin_date date not null default current_date,
  weight_kg numeric,
  sleep_hrs numeric,
  energy int,
  soreness int,
  clothes_fit text,
  created_at timestamptz default now()
);

create table if not exists public.nutrition_logs (
  id uuid primary key default gen_random_uuid(),
  profile_slug text not null references public.profiles(slug) on delete cascade,
  log_date date not null default current_date,
  diet_protocol text default 'balanced',
  water_litres numeric default 0,
  logged_meals jsonb default '[]'::jsonb,
  supplements jsonb default '[]'::jsonb,
  updated_at timestamptz default now()
);

-- Legacy tables stay private until an authenticated owner model is configured.
alter table public.profiles enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.daily_checkins enable row level security;
alter table public.nutrition_logs enable row level security;
revoke all on public.profiles, public.workout_sessions, public.daily_checkins, public.nutrition_logs from anon, authenticated;
