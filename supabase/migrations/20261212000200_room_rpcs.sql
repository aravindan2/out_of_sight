-- Transaction boundary for the hosted game adapter. These SECURITY DEFINER
-- functions are deliberately callable only with the service role; user_id is
-- passed by the trusted edge function after verifying the Supabase JWT.

create or replace function public.load_room(p_code text, p_user_id uuid)
returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_room public.game_rooms;
  v_snapshot jsonb;
  v_authority jsonb;
begin
  select r.* into v_room from public.game_rooms r where r.code = upper(p_code);
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.game_members m
                 where m.room_id = v_room.id and m.user_id = p_user_id and m.departed_at is null) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  select s.snapshot into v_snapshot from public.game_snapshots s where s.room_id = v_room.id;
  select a.state into v_authority from game_private.room_authority a where a.room_id = v_room.id;
  return jsonb_build_object(
    'id', v_room.id, 'code', v_room.code, 'dataset_version', v_room.dataset_version,
    'state_version', v_room.state_version, 'deadline', v_room.deadline,
    'snapshot', v_snapshot, 'authority', v_authority
  );
end;
$$;

create or replace function public.create_room(
  p_code text, p_user_id uuid, p_member_kind text, p_dataset_version text, p_state jsonb
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare v_room public.game_rooms;
begin
  if p_member_kind not in ('player', 'spectator') or jsonb_typeof(p_state) <> 'object' then
    raise exception 'invalid_room' using errcode = '22023';
  end if;
  insert into public.game_rooms(code, dataset_version) values (upper(p_code), p_dataset_version)
    returning * into v_room;
  insert into public.game_members(room_id, user_id, member_kind) values (v_room.id, p_user_id, p_member_kind);
  insert into public.game_snapshots(room_id, state_version, snapshot) values (v_room.id, 0, p_state);
  insert into game_private.room_authority(room_id, state) values (v_room.id, p_state);
  return jsonb_build_object('id', v_room.id, 'code', v_room.code, 'state_version', 0);
end;
$$;

create or replace function public.commit_room(
  p_room_id uuid, p_user_id uuid, p_expected_state_version bigint, p_command_id text,
  p_state jsonb, p_snapshot jsonb, p_events jsonb, p_members jsonb, p_result jsonb
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, game_private
as $$
declare
  v_version bigint;
  v_existing jsonb;
  v_event jsonb;
  v_member jsonb;
  v_seq bigint;
begin
  if jsonb_typeof(p_state) <> 'object' or jsonb_typeof(p_snapshot) <> 'object'
     or jsonb_typeof(p_events) <> 'array' or jsonb_typeof(p_members) <> 'array'
     or jsonb_typeof(p_result) <> 'object' then
    raise exception 'invalid_commit_shape' using errcode = '22023';
  end if;
  perform 1 from public.game_rooms where id = p_room_id for update;
  if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.game_members
                 where room_id = p_room_id and user_id = p_user_id and departed_at is null) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  select result into v_existing from game_private.processed_commands
   where room_id = p_room_id and user_id = p_user_id and command_id = p_command_id;
  if found then return v_existing || jsonb_build_object('duplicate', true); end if;

  select state_version, last_event_seq into v_version, v_seq
    from public.game_rooms where id = p_room_id;
  if v_version <> p_expected_state_version then
    raise exception 'state_version_conflict' using errcode = '40001',
      detail = jsonb_build_object('expected', p_expected_state_version, 'actual', v_version)::text;
  end if;

  update public.game_rooms set state_version = v_version + 1 where id = p_room_id;
  update public.game_snapshots set state_version = v_version + 1, snapshot = p_snapshot where room_id = p_room_id;
  update game_private.room_authority set state = p_state where room_id = p_room_id;

  for v_member in select value from jsonb_array_elements(p_members) loop
    if v_member->>'user_id' is null or v_member->>'member_kind' not in ('player', 'spectator') then
      raise exception 'invalid_member' using errcode = '22023';
    end if;
    insert into public.game_members(room_id, user_id, member_kind, departed_at)
    values (p_room_id, (v_member->>'user_id')::uuid, v_member->>'member_kind',
            case when coalesce((v_member->>'active')::boolean, true) then null else now() end)
    on conflict (room_id, user_id) do update
      set member_kind = excluded.member_kind, departed_at = excluded.departed_at;
  end loop;

  for v_event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(v_event) <> 'object' or v_event->>'kind' is null
       or jsonb_typeof(coalesce(v_event->'payload', '{}'::jsonb)) <> 'object' then
      raise exception 'invalid_event' using errcode = '22023';
    end if;
    v_seq := v_seq + 1;
    insert into public.game_events(room_id, seq, kind, payload)
      values (p_room_id, v_seq, v_event->>'kind', coalesce(v_event->'payload', '{}'::jsonb));
  end loop;
  update public.game_rooms set last_event_seq = v_seq where id = p_room_id;
  insert into game_private.processed_commands(room_id, user_id, command_id, state_version, result)
    values (p_room_id, p_user_id, p_command_id, v_version + 1, p_result);
  return p_result || jsonb_build_object('state_version', v_version + 1, 'last_event_seq', v_seq);
end;
$$;

revoke all on function public.load_room(text, uuid) from public, anon, authenticated;
revoke all on function public.create_room(text, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.commit_room(uuid, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.load_room(text, uuid) to service_role;
grant execute on function public.create_room(text, uuid, text, text, jsonb) to service_role;
grant execute on function public.commit_room(uuid, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb)
  to service_role;
