/**
 * Execute one deterministic authority transition against persisted state.
 *
 * The transition is deliberately re-run after a CAS conflict. It must not
 * perform I/O or generate unrepeatable values; pass a stable `now` and
 * idempotency key in its input. Storage owns atomic duplicate detection.
 */
export async function transactRoom({
  load,
  commit,
  transition,
  code,
  userId,
  commandId,
  maxAttempts = 5,
  now = Date.now(),
}) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const current = await load(code, userId)
    if (!current) return { status: 404, body: { error: 'Room not found' } }

    const outcome = await transition({
      state: structuredClone(current.state),
      stateVersion: current.state_version,
      userId,
      commandId,
      now,
    })
    if (outcome.status !== 200 && outcome.status !== 201) {
      return { status: outcome.status, body: outcome.body }
    }
    if (!outcome.changed) return { status: outcome.status, body: outcome.body }

    try {
      const committed = await commit({
        roomId: current.id ?? current.room_id,
        userId,
        expectedStateVersion: current.state_version,
        commandId,
        state: outcome.state,
        snapshot: outcome.snapshot,
        events: outcome.events ?? [],
        members: outcome.members ?? [],
        result: outcome.body,
      })
      return {
        status: outcome.status,
        body: committed.result ?? committed,
      }
    } catch (error) {
      if (!isVersionConflict(error)) throw error
    }
  }
  return { status: 409, body: { error: 'Room changed concurrently; retry the request' } }
}

function isVersionConflict(error) {
  if (!error || typeof error !== 'object') return false
  const candidate = error
  return candidate.status === 409
    || candidate.detail?.includes?.('state_version_conflict') === true
}

/**
 * Add the persisted identifier required for Realtime subscription to an
 * already-allowlisted viewer projection. Never spreads the room aggregate.
 */
export function viewerState(roomId, projection) {
  if (typeof roomId !== 'string' || !projection || typeof projection !== 'object'
    || Array.isArray(projection)) {
    throw new TypeError('A room UUID and object projection are required')
  }
  return { ...projection, roomId }
}
