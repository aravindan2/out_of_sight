import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261212000200_room_rpcs.sql', import.meta.url), 'utf8')
const storage = await readFile(new URL('../supabase/migrations/20261212000100_room_storage.sql', import.meta.url), 'utf8')
const onboarding = await readFile(new URL('../supabase/migrations/20261212000300_onboarding_rpcs.sql', import.meta.url), 'utf8')
const atomicJoin = await readFile(new URL('../supabase/migrations/20261212000400_atomic_join_state.sql', import.meta.url), 'utf8')
const seed = await readFile(new URL('../scripts/seed-mta-supabase.mjs', import.meta.url), 'utf8')

test('room RPC migration is service-role-only and requires explicit UUID membership', () => {
  for (const functionName of ['load_room', 'create_room', 'commit_room']) {
    assert.match(migration, new RegExp(`function public\\.${functionName}\\(`))
    assert.match(migration, new RegExp(`grant execute on function public\\.${functionName}[\\s\\S]*?to service_role`))
    assert.match(migration, new RegExp(`revoke all on function public\\.${functionName}[\\s\\S]*?from public, anon, authenticated`))
  }
  assert.match(migration, /p_user_id uuid/)
  assert.match(migration, /m\.user_id = p_user_id and m\.departed_at is null/)
})

test('command commit protects against stale versions and applies durable effects in one transaction', () => {
  assert.match(migration, /for update/)
  assert.match(migration, /state_version_conflict/)
  assert.match(migration, /processed_commands/)
  assert.match(migration, /game_snapshots/)
  assert.match(migration, /game_events/)
  assert.match(migration, /jsonb_array_elements\(p_members\)/)
  assert.match(storage, /create table game_private\.room_authority/)
})

test('MTA seed uses an environment-provided service key and idempotent dataset/station upserts', () => {
  assert.match(seed, /SUPABASE_SERVICE_ROLE_KEY/)
  assert.match(seed, /upsert\(\{ version: manifest\.version, manifest \}/)
  assert.match(seed, /onConflict: 'dataset_version,station_id'/)
  assert.doesNotMatch(seed, /console\.log\([^)]*serviceRoleKey/)
})

test('onboarding RPCs are service-role-only and keep room lookup aggregates off public APIs', () => {
  for (const name of ['lookup_room_for_join', 'join_room', 'list_user_rooms', 'create_room']) {
    assert.match(onboarding, new RegExp(`function public\\.${name}\\(`))
    assert.match(onboarding, new RegExp(`revoke all on function public\\.${name}[\\s\\S]*?from public, anon, authenticated`))
    assert.match(onboarding, new RegExp(`grant execute on function public\\.${name}[\\s\\S]*?to service_role`))
  }
  assert.match(onboarding, /lookup_room_for_join[\s\S]*?authority[\s\S]*?v_aggregate/)
  assert.match(onboarding, /create_room[\s\S]*?p_snapshot jsonb,[\s\S]*?p_state jsonb/)
  assert.match(onboarding, /join_room[\s\S]*?p_expected_state_version bigint/)
  assert.match(onboarding, /values \(v_room\.id, 0, p_snapshot\)/)
  assert.match(onboarding, /values \(v_room\.id, p_state\)/)
})

test('join performs a room-locked version check for new members and permits active reconnection', () => {
  assert.match(onboarding, /where r\.code = upper\(trim\(p_code\)\)[\s\S]*?for update/)
  assert.match(onboarding, /state_version_conflict/)
  assert.match(onboarding, /m\.user_id = p_user_id and m\.departed_at is null/)
  assert.match(onboarding, /membership_departed/)
  assert.match(onboarding, /insert into public\.game_members\(room_id, user_id, member_kind\)/)
  assert.match(onboarding, /where m\.user_id = p_user_id and m\.departed_at is null/)
})

test('join_room_state matches Edge arguments and is service-role-only', () => {
  assert.match(atomicJoin, /function public\.join_room_state\(\s*p_code text,\s*p_user_id uuid,\s*p_expected_state_version bigint,\s*p_command_id text,\s*p_state jsonb,\s*p_snapshot jsonb,\s*p_events jsonb,\s*p_members jsonb,\s*p_result jsonb/s)
  assert.match(atomicJoin, /revoke all on function public\.join_room_state\(text, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb\)\s+from public, anon, authenticated/)
  assert.match(atomicJoin, /grant execute on function public\.join_room_state\(text, uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, jsonb\)\s+to service_role/)
})

test('join_room_state CAS commits caller admission, state, safe snapshot, events, members, and result atomically', () => {
  assert.match(atomicJoin, /where r\.code = upper\(trim\(p_code\)\)\s+for update/)
  assert.match(atomicJoin, /state_version_conflict/)
  assert.match(atomicJoin, /verified_user_not_active_in_state/)
  assert.match(atomicJoin, /update public\.game_snapshots/)
  assert.match(atomicJoin, /update game_private\.room_authority/)
  assert.match(atomicJoin, /insert into public\.game_members/)
  assert.match(atomicJoin, /insert into public\.game_events/)
  assert.match(atomicJoin, /insert into game_private\.processed_commands/)
  assert.match(atomicJoin, /'result', p_result/)
  assert.match(atomicJoin, /return v_existing \|\| jsonb_build_object\('duplicate', true\)/)
  assert.match(atomicJoin, /values \(v_room\.id, p_user_id, p_command_id, v_room\.state_version \+ 1, v_commit_result\)/)
})

test('room deadline metadata tracks aggregate writes and home-room RPC returns Edge contract fields', () => {
  assert.match(atomicJoin, /create trigger room_authority_sync_metadata/)
  assert.match(atomicJoin, /deadline = case[\s\S]*?to_timestamp\(v_deadline::double precision \/ 1000\.0\)/)
  assert.match(atomicJoin, /updated_at = coalesce/)
  assert.match(atomicJoin, /'role', coalesce\([\s\S]*?m\.member_kind/)
  assert.match(atomicJoin, /'host', a\.state->>'host' = p_user_id::text/)
  assert.match(atomicJoin, /'updated_at', r\.updated_at/)
})
