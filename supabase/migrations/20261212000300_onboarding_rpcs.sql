-- Onboarding transaction boundaries. Aggregate-bearing responses are available
-- only through functions granted to service_role; edge handlers must derive
-- p_user_id from the verified Supabase access token.

create or replace function public.lookup_room_for_join(p_code text)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_room public.game_rooms;
  v_aggregate jsonb;
  v_snapshot jsonb;
begin
  select r.* into v_room
    from public.game_rooms r
    where r.code = upper(trim(p_code));
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  select a.state into v_aggregate from game_private.room_authority a where a.room_id = v_room.id;
  select s.snapshot into v_snapshot from public.game_snapshots s where s.room_id = v_room.id;
  return jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'dataset_version', v_room.dataset_version,
    'state_version', v_room.state_version,
    'last_event_seq', v_room.last_event_seq,
    'deadline', v_room.deadline,
    'snapshot', v_snapshot,
    'authority', v_aggregate
  );
end;
$$;

create or replace function public.join_room(
  p_code text,
  p_user_id uuid,
  p_expected_state_version bigint,
  p_member_kind text default 'player'
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_room public.game_rooms;
  v_existing_kind text;
  v_aggregate jsonb;
  v_snapshot jsonb;
  v_reconnected boolean := false;
begin
  if p_user_id is null or p_member_kind is null or p_member_kind not in ('player', 'spectator') then
    raise exception 'invalid_join' using errcode = '22023';
  end if;

  select r.* into v_room
    from public.game_rooms r
    where r.code = upper(trim(p_code))
    for update;
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;

  -- Reconnection is permitted for active membership even if the lobby version
  -- advanced since the client last saw it. Departed users cannot silently rejoin.
  select m.member_kind into v_existing_kind
    from public.game_members m
    where m.room_id = v_room.id and m.user_id = p_user_id and m.departed_at is null
    for update;
  if found then
    v_reconnected := true;
  else
    if exists (select 1 from public.game_members m
               where m.room_id = v_room.id and m.user_id = p_user_id) then
      raise exception 'membership_departed' using errcode = '42501';
    end if;
    if v_room.state_version <> p_expected_state_version then
      raise exception 'state_version_conflict' using errcode = '40001',
        detail = jsonb_build_object(
          'expected', p_expected_state_version, 'actual', v_room.state_version
        )::text;
    end if;
    insert into public.game_members(room_id, user_id, member_kind)
      values (v_room.id, p_user_id, p_member_kind);
  end if;

  select a.state into v_aggregate from game_private.room_authority a where a.room_id = v_room.id;
  select s.snapshot into v_snapshot from public.game_snapshots s where s.room_id = v_room.id;
  return jsonb_build_object(
    'id', v_room.id, 'code', v_room.code, 'dataset_version', v_room.dataset_version,
    'state_version', v_room.state_version, 'last_event_seq', v_room.last_event_seq,
    'member_kind', coalesce(v_existing_kind, p_member_kind), 'reconnected', v_reconnected,
    'snapshot', v_snapshot, 'authority', v_aggregate
  );
end;
$$;

create or replace function public.list_user_rooms(p_user_id uuid)
returns jsonb
language plpgsql security definer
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
    'member_kind', m.member_kind,
    'joined_at', m.joined_at,
    'snapshot', s.snapshot
  ) order by m.joined_at desc), '[]'::jsonb)
  into v_rooms
  from public.game_members m
  join public.game_rooms r on r.id = m.room_id
  left join public.game_snapshots s on s.room_id = r.id
  where m.user_id = p_user_id and m.departed_at is null;
  return v_rooms;
end;
$$;

-- New creation signature explicitly separates the safe public projection from
-- the private engine aggregate. Keep the earlier signature/grants intact for
-- rollback compatibility while new edge code moves to this overload.
create or replace function public.create_room(
  p_code text,
  p_user_id uuid,
  p_member_kind text,
  p_dataset_version text,
  p_snapshot jsonb,
  p_state jsonb
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare v_room public.game_rooms;
begin
  if p_user_id is null or p_member_kind is null or p_member_kind not in ('player', 'spectator')
     or jsonb_typeof(p_snapshot) <> 'object' or jsonb_typeof(p_state) <> 'object' then
    raise exception 'invalid_room' using errcode = '22023';
  end if;
  insert into public.game_rooms(code, dataset_version)
    values (upper(trim(p_code)), p_dataset_version)
    returning * into v_room;
  insert into public.game_members(room_id, user_id, member_kind)
    values (v_room.id, p_user_id, p_member_kind);
  insert into public.game_snapshots(room_id, state_version, snapshot)
    values (v_room.id, 0, p_snapshot);
  insert into game_private.room_authority(room_id, state)
    values (v_room.id, p_state);
  return jsonb_build_object(
    'id', v_room.id, 'code', v_room.code, 'dataset_version', v_room.dataset_version,
    'state_version', 0, 'snapshot', p_snapshot
  );
end;
$$;

revoke all on function public.lookup_room_for_join(text) from public, anon, authenticated;
revoke all on function public.join_room(text, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.list_user_rooms(uuid) from public, anon, authenticated;
revoke all on function public.create_room(text, uuid, text, text, jsonb, jsonb) from public, anon, authenticated;

grant execute on function public.lookup_room_for_join(text) to service_role;
grant execute on function public.join_room(text, uuid, bigint, text) to service_role;
grant execute on function public.list_user_rooms(uuid) to service_role;
grant execute on function public.create_room(text, uuid, text, text, jsonb, jsonb) to service_role;
