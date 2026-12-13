# `game-api`

`server/authority.mjs` is the transport-neutral instance of the existing Node
authority: it accepts injected aggregate state, verified identity, dataset,
clock, and persistence callback, then handles a Web `Request`. The local
`server/index.mjs` supplies its file-backed store and Node HTTP listener.
Production constructs a fresh instance per request from Supabase storage; no
room state is retained in an Edge worker.

The Edge verifies the bearer token with Supabase Auth. `storage.ts` calls the
service-only RPCs using that verified UUID:

- `create_room(..., p_snapshot, p_state)` stores separate safe projection and
  private aggregate.
- `load_room(p_code, p_user_id)` loads an active member's room/version.
- `lookup_room_for_join(p_code)` reads a room for preflight join validation.
- `commit_room(...)` atomically writes aggregate, safe snapshot, events,
  membership synchronization, and processed-command result with CAS.
- `list_user_rooms(p_user_id)` provides memberships for the home screen.

The same existing game transition logic is used in both local and hosted paths.
For room commands/reads, the Edge loads, executes against a request-local
aggregate, and commits only changes. On `state_version_conflict`, it reloads and
reruns the transition with the same request clock, bounded to five attempts.
Command idempotency is persisted in the commit transaction. `roomId` is added
only to viewer responses and safe public snapshots.

`p_snapshot` and `p_events` are generated from allowlisted projections safe for
all room members, including spectators. Role-specific responses come from the
legacy player projection; the private aggregate is never returned.

**Join integration requires one additional storage operation.** The migration's
`join_room` only inserts membership; calling it separately from the validated
legacy join transition can leave a partially joined user on a later CAS
conflict. The Edge expects storage to provide an atomic
`join_room_state(p_code, p_user_id, p_expected_state_version, p_command_id,
p_state, p_snapshot, p_events, p_members, p_result)` transaction before
new-member joins can be enabled. Active-member reconnects use `load_room`.

The current `list_user_rooms` migration response also lacks the legacy
membership `role`, `host`, and `updatedAt` fields; the Edge maps these fields
without fabricating values pending the storage adjustment.
