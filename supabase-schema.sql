-- Supabase Postgres schema for F1 3D Grand Prix Multiplayer (2–22 drivers)
-- Run this once in the Supabase SQL Editor (free tier works).

create table if not exists public.f1_rooms (
  id text primary key,
  name text not null,
  code text not null unique,
  visibility text not null check (visibility in ('public', 'private')) default 'public',
  password_hash text,
  host text not null,
  mode text not null check (mode in ('gp_race', 'team_career', 'driver_only', 'mario_kart')) default 'gp_race',
  max_drivers integer not null check (max_drivers between 2 and 22) default 22,
  human_players jsonb not null default '[]'::jsonb,
  partner_name text not null default '',
  track_id text not null default 'monza_park',
  transport text not null check (transport in ('webrtc_p2p', 'supabase_realtime', 'local_db')) default 'webrtc_p2p',
  created_at timestamptz not null default now()
);

create index if not exists idx_f1_rooms_visibility_created
  on public.f1_rooms (visibility, created_at desc);

alter table public.f1_rooms enable row level security;

-- Allow reading public servers and looking up rooms by code
create policy "Read public rooms"
  on public.f1_rooms for select
  using (visibility = 'public' or auth.role() = 'anon' or auth.role() = 'authenticated');

-- Allow creating rooms from the web client
create policy "Create rooms"
  on public.f1_rooms for insert
  with check (max_drivers between 2 and 22);

-- Allow updating room player lists
create policy "Update rooms"
  on public.f1_rooms for update
  using (true)
  with check (max_drivers between 2 and 22);
