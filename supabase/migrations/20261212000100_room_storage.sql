-- Public projections and private authority storage. No browser writes.
create schema if not exists game_private;
revoke all on schema game_private from public, anon, authenticated;

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

create table public.game_datasets (
  version text primary key,
  manifest jsonb not null check (jsonb_typeof(manifest) = 'object')
);

create table public.game_stations (
  dataset_version text not null references public.game_datasets(version),
  station_id text not null,
  station jsonb not null check (jsonb_typeof(station) = 'object'),
  primary key (dataset_version, station_id)
);

create table public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  dataset_version text not null references public.game_datasets(version),
  state_version bigint not null default 0 check (state_version >= 0),
  last_event_seq bigint not null default 0 check (last_event_seq >= 0),
  deadline timestamptz,
  created_at timestamptz not null default now()
);
create index game_rooms_deadline_idx on public.game_rooms(deadline) where deadline is not null;

create table public.game_members (
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  member_kind text not null check (member_kind in ('player', 'spectator')),
  joined_at timestamptz not null default now(),
  departed_at timestamptz,
  primary key (room_id, user_id)
);
create index game_members_user_idx on public.game_members(user_id, room_id) where departed_at is null;

create table public.game_snapshots (
  room_id uuid primary key references public.game_rooms(id) on delete cascade,
  state_version bigint not null check (state_version >= 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object')
);

create table public.game_events (
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  seq bigint not null check (seq > 0),
  kind text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  primary key (room_id, seq)
);

-- Keep the full legacy aggregate private during the engine migration.
-- The command transaction must produce separate, explicitly allowlisted projections.
create table game_private.room_authority (
  room_id uuid primary key references public.game_rooms(id) on delete cascade,
  state jsonb not null check (jsonb_typeof(state) = 'object')
);

create table game_private.processed_commands (
  room_id uuid not null,
  user_id uuid not null,
  command_id text not null check (char_length(command_id) between 1 and 100),
  state_version bigint not null check (state_version >= 0),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  primary key (room_id, user_id, command_id),
  foreign key (room_id, user_id) references public.game_members(room_id, user_id) on delete cascade
);

alter table public.game_datasets enable row level security;
alter table public.game_stations enable row level security;
alter table public.game_rooms enable row level security;
alter table public.game_members enable row level security;
alter table public.game_snapshots enable row level security;
alter table public.game_events enable row level security;
alter table game_private.room_authority enable row level security;
alter table game_private.processed_commands enable row level security;

revoke all on public.game_datasets, public.game_stations, public.game_rooms,
  public.game_members, public.game_snapshots, public.game_events
  from public, anon, authenticated;
revoke all on all tables in schema game_private from public, anon, authenticated;

grant select on public.game_datasets, public.game_stations, public.game_rooms,
  public.game_members, public.game_snapshots, public.game_events to authenticated;

create policy game_datasets_read on public.game_datasets for select to authenticated using (true);
create policy game_stations_read on public.game_stations for select to authenticated using (true);
create policy game_own_active_membership on public.game_members for select to authenticated
  using (user_id = (select auth.uid()) and departed_at is null);

create policy game_room_member_read on public.game_rooms for select to authenticated
  using (exists (select 1 from public.game_members m where m.room_id = game_rooms.id
    and m.user_id = (select auth.uid()) and m.departed_at is null));
create policy game_snapshot_member_read on public.game_snapshots for select to authenticated
  using (exists (select 1 from public.game_members m where m.room_id = game_snapshots.room_id
    and m.user_id = (select auth.uid()) and m.departed_at is null));
create policy game_event_member_read on public.game_events for select to authenticated
  using (exists (select 1 from public.game_members m where m.room_id = game_events.room_id
    and m.user_id = (select auth.uid()) and m.departed_at is null));

alter publication supabase_realtime add table public.game_events;
