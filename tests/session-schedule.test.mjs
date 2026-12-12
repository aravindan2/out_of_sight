import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SESSION_SCHEDULE, scheduleForRoom, scheduledHider, validateSessionSchedule } from '../shared/session-schedule.mjs'

const options = overrides => ({ ...DEFAULT_SESSION_SCHEDULE, ...overrides })

test('validates player count and rejects invalid duration combinations', () => {
  assert.equal(validateSessionSchedule(options({}), 1).valid, false)
  assert.equal(validateSessionSchedule(options({}), 5).valid, false)
  assert.equal(validateSessionSchedule(options({ headStartMs: -1 }), 2).valid, false)
  assert.equal(validateSessionSchedule(options({ roundsPerPlayer: 0 }), 2).valid, false)
  const overCeiling = validateSessionSchedule(options({
    roundsPerPlayer: 3, durationCeilingMs: 1,
  }), 4)
  assert.equal(overCeiling.valid, false)
  assert.equal(overCeiling.maximumDurationMs, 4 * 3 * 150_000)
})

test('calculates equal turns for two and four players', () => {
  for (const roster of [['a', 'b'], ['a', 'b', 'c', 'd']]) {
    const result = validateSessionSchedule(options({ roundsPerPlayer: 2 }), roster.length)
    assert.equal(result.valid, true)
    assert.equal(result.plannedTurns, roster.length * 2)
    const turns = Array.from({ length: result.plannedTurns }, (_, i) => scheduledHider(result.schedule, roster, i))
    for (const id of roster) assert.equal(turns.filter(turn => turn === id).length, 2)
  }
})

test('early capture does not change planned hider sequence or append turns', () => {
  const roster = ['a', 'b']
  const schedule = options({ roundsPerPlayer: 1 })
  assert.equal(scheduledHider(schedule, roster, 0), 'a')
  // A captured result only completes the current turn; later indices are fixed.
  assert.equal(scheduledHider(schedule, roster, 1), 'b')
  assert.equal(scheduledHider(schedule, roster, 2), null)
})

test('a tie does not alter equal-turn plan', () => {
  const roster = ['a', 'b', 'c', 'd']
  const schedule = options({ roundsPerPlayer: 1 })
  assert.deepEqual(roster.map((_, i) => scheduledHider(schedule, roster, i)), roster)
})

test('rooms without a schedule retain legacy one-turn rotation', () => {
  assert.deepEqual(scheduleForRoom({}), { ...DEFAULT_SESSION_SCHEDULE, roundsPerPlayer: 1 })
  const persisted = { roundsPerPlayer: 2, headStartMs: 10, seekingCapMs: 20, transitionBufferMs: 3, durationCeilingMs: 1000 }
  assert.equal(scheduleForRoom({ schedule: persisted }), persisted)
})
