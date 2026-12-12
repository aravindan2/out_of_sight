import test from 'node:test'
import assert from 'node:assert/strict'
import { validateCommandBody } from '../server/guards.mjs'

test('schedule command payload is allowlisted and integer validated', () => {
  const payload = {
    roundsPerPlayer: 2,
    headStartMs: 15_000,
    seekingCapMs: 120_000,
    transitionBufferMs: 5_000,
    durationCeilingMs: 900_000,
  }
  assert.equal(validateCommandBody({ id: 'schedule', type: 'configure-schedule', payload }), null)
  assert.equal(validateCommandBody({ id: 'schedule-extra', type: 'configure-schedule', payload: { ...payload, host: true } }), 'Unexpected command payload field')
  assert.equal(validateCommandBody({ id: 'schedule-string', type: 'configure-schedule', payload: { ...payload, headStartMs: '15000' } }), 'Invalid headStartMs')
  assert.equal(validateCommandBody({ id: 'schedule-fraction', type: 'configure-schedule', payload: { ...payload, roundsPerPlayer: 1.5 } }), 'Invalid roundsPerPlayer')
})
