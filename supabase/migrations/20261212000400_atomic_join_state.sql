-- Atomic admission plus state transition used by RoomStorage.joinWithState.
-- This RPC trusts neither browser IDs nor caller-provided authorization: the
-- Edge handler supplies the verified auth.users UUID and guards invite rules.

alter table public.game_rooms
  add column if not exists updated_at timestamptz not null default now();

-- Keep the indexed deadline and list timestamp synchronized with the private
-- aggregate whenever create/commit/join writes it. Legacy game deadlines are
-- epoch milliseconds; ISO timestamps are accepted for forward compatibility.
create or replace function game_private.sync_room_authority_metadata()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_deadline text;
begin
  v_deadline := new.state->>'deadline';
  update public.game_rooms
    set deadline = case
      when v_deadline is null or v_deadline = '' then null
      when v_deadline ~ '^[0-9]+([.][0-9]+)?$'
        then to_timestamp(v_deadline::double precision / 1000.0)
      else v_deadline::timestamptz
    end,
    updated_at = coalesce(
      case
        when new.state->>'updatedAt' ~ '^[0-9]+([.][0-9]+)?$'
          then to_timestamp((new.state->>'updatedAt')::double precision / 1000.0)
        else nullif(new.state->>'updatedAt', '')::timestamptz
      end,
      now()
    )
    where id = new.room_id;
  return new;
end;
$$;

drop trigger if exists room_authority_sync_metadata on game_private.room_authority;
create trigger room_authority_sync_metadata
  after insert or update on game_private.room_authority
  for each row execute function game_private.sync_room_authority_metadata();

create or replace function public.join_room_state(
  p_code text,
  p_user_id uuid,
  p_expected_state_version bigint,
  p_command_id text,
  p_state jsonb,
  p_snapshot jsonb,
  p_events jsonb,
  p_members jsonb,
  p_result jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_room public.game_rooms;
  v_existing jsonb;
  v_commit_result jsonb;
  v_event jsonb;
  v_member jsonb;
  v_seq bigint;
begin
  if p_user_id is null or p_command_id is null
     or char_length(p_command_id) not between 1 and 100
     or jsonb_typeof(p_state) <> 'object'
     or jsonb_typeof(p_snapshot) <> 'object'
     or jsonb_typeof(p_events) <> 'array'
     or jsonb_typeof(p_members) <> 'array'
     or jsonb_typeof(p_result) <> 'object' then
    raise exception 'invalid_join_commit' using errcode = '22023';
  end if;

  select r.* into v_room
    from public.game_rooms r
    where r.code = upper(trim(p_code))
    for update;
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;

  -- Idempotent retry may arrive after the first transaction inserted the
  -- caller's membership and advanced state_version.
  select result into v_existing
    from game_private.processed_commands
    where room_id = v_room.id and user_id = p_user_id and command_id = p_command_id;
  if found then return v_existing || jsonb_build_object('duplicate', true); end if;

  if exists (select 1 from public.game_members
             where room_id = v_room.id and user_id = p_user_id) then
    raise exception 'already_a_member' using errcode = '23505';
  end if;
  if v_room.state_version <> p_expected_state_version then
    raise exception 'state_version_conflict' using errcode = '40001',
      detail = jsonb_build_object(
        'expected', p_expected_state_version, 'actual', v_room.state_version
      )::text;
  end if;
  if not exists (
    select 1
    from jsonb_array_elements(p_members) as m(value)
    where m.value->>'user_id' = p_user_id::text
      and (m.value->>'active')::boolean is true
      and m.value->>'member_kind' in ('player', 'spectator')
  ) then
    raise exception 'verified_user_not_active_in_state' using errcode = '42501';
  end if;

  -- All operations below share this function's transaction. Any malformed
  -- event/member or FK failure rolls back both admission and state mutation.
  update public.game_rooms set state_version = v_room.state_version + 1
    where id = v_room.id;
  update public.game_snapshots
    set state_version = v_room.state_version + 1, snapshot = p_snapshot
    where room_id = v_room.id;
  if not found then raise exception 'room_snapshot_missing' using errcode = 'P0002'; end if;
  update game_private.room_authority set state = p_state where room_id = v_room.id;
  if not found then raise exception 'room_authority_missing' using errcode = 'P0002'; end if;

  for v_member in select value from jsonb_array_elements(p_members) loop
    if v_member->>'user_id' is null
       or v_member->>'member_kind' not in ('player', 'spectator')
       or coalesce(v_member->>'active', 'true') not in ('true', 'false') then
      raise exception 'invalid_member' using errcode = '22023';
    end if;
    insert into public.game_members(room_id, user_id, member_kind, departed_at)
    values (
      v_room.id,
      (v_member->>'user_id')::uuid,
      v_member->>'member_kind',
      case when (v_member->>'active')::boolean then null else now() end
    )
    on conflict (room_id, user_id) do update
      set member_kind = excluded.member_kind, departed_at = excluded.departed_at;
  end loop;

  v_seq := v_room.last_event_seq;
  for v_event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(v_event) <> 'object' or v_event->>'kind' is null
       or jsonb_typeof(coalesce(v_event->'payload', '{}'::jsonb)) <> 'object' then
      raise exception 'invalid_event' using errcode = '22023';
    end if;
    v_seq := v_seq + 1;
    insert into public.game_events(room_id, seq, kind, payload)
      values (v_room.id, v_seq, v_event->>'kind', coalesce(v_event->'payload', '{}'::jsonb));
  end loop;
  update public.game_rooms set last_event_seq = v_seq where id = v_room.id;

  v_commit_result := jsonb_build_object(
    'result', p_result,
    'state_version', v_room.state_version + 1,
    'last_event_seq', v_seq
  );
  insert into game_private.processed_commands(room_id, user_id, command_id, state_version, result)
    values (v_room.id, p_user_id, p_command_id, v_room.state_version + 1, v_commit_result);
  return v_commit_result;
end;
$$;

revoke all on function public.join_room_state(text, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.join_room_state(text, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;

-- Edge's home-room response expects the caller's role, host flag, and updatedAt.
create or replace function public.list_user_rooms(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, game_private
as $$
declare v_rooms jsonb;
begin
  if p_user_id is null then raise exception 'invalid_user' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'code', r.code,
    'dataset_version', r.dataset_version,
    'state_version', r.state_version,
    'last_event_seq', r.last_event_seq,
    'role', coalesce((
      select player->>'role'
      from jsonb_array_elements(coalesce(a.state->'players', '[]'::jsonb)) as players(player)
      where player->>'id' = p_user_id::text
      limit 1
    ), m.member_kind),
    'host', a.state->>'host' = p_user_id::text,
    'updated_at', r.updated_at,
    'snapshot', s.snapshot
  ) order by r.updated_at desc), '[]'::jsonb)
  into v_rooms
  from public.game_members m
  join public.game_rooms r on r.id = m.room_id
  left join public.game_snapshots s on s.room_id = r.id
  left join game_private.room_authority a on a.room_id = r.id
  where m.user_id = p_user_id and m.departed_at is null;
  return v_rooms;
end;
$$;

-- CREATE OR REPLACE retains the service_role-only grant established earlier.
