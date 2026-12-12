/**
 * Pure schedule rules for local multiplayer sessions.
 *
 * A schedule is immutable once play starts. A completed/early-captured round
 * never changes the roster or creates a replacement turn.
 */
export const DEFAULT_SESSION_SCHEDULE = Object.freeze({
  roundsPerPlayer: 1,
  headStartMs: 15_000,
  seekingCapMs: 120_000,
  transitionBufferMs: 15_000,
  durationCeilingMs: 30 * 60_000,
})

export function validateSessionSchedule(input, playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
    return { valid: false, error: 'A session requires 2–4 players' }
  }
  const schedule = { ...DEFAULT_SESSION_SCHEDULE, ...input }
  for (const key of ['roundsPerPlayer', 'headStartMs', 'seekingCapMs', 'transitionBufferMs', 'durationCeilingMs']) {
    if (!Number.isSafeInteger(schedule[key]) || schedule[key] < (key === 'roundsPerPlayer' ? 1 : 0)) {
      return { valid: false, error: `${key} must be a valid non-negative integer` }
    }
  }
  if (schedule.seekingCapMs === 0) {
    return { valid: false, error: 'seekingCapMs must be greater than zero' }
  }
  const maximumDurationMs = playerCount * schedule.roundsPerPlayer *
    (schedule.headStartMs + schedule.seekingCapMs + schedule.transitionBufferMs)
  if (maximumDurationMs > schedule.durationCeilingMs) {
    return { valid: false, error: 'Maximum session duration exceeds the host-selected ceiling', maximumDurationMs }
  }
  return { valid: true, schedule, playerCount, plannedTurns: playerCount * schedule.roundsPerPlayer, maximumDurationMs }
}

/** Produce the fixed equal-turn order; round index is zero-based. */
export function scheduledHider(schedule, roster, roundIndex) {
  if (!Array.isArray(roster) || roster.length < 2 || roster.length > 4 ||
      !Number.isInteger(schedule?.roundsPerPlayer) || schedule.roundsPerPlayer < 1 ||
      !Number.isInteger(roundIndex) || roundIndex < 0) return null
  const totalTurns = roster.length * schedule.roundsPerPlayer
  if (roundIndex >= totalTurns) return null
  return roster[roundIndex % roster.length]
}

/**
 * Persisted legacy rooms had one turn per player and global timing constants.
 * Keep that exact rotation when loading them; no schedule means legacy defaults.
 */
export function scheduleForRoom(room) {
  if (room?.schedule) return room.schedule
  return { ...DEFAULT_SESSION_SCHEDULE, roundsPerPlayer: 1 }
}
