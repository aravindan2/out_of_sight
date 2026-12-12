import { test } from 'node:test'
import assert from 'node:assert/strict'
import { transactRoom, viewerState } from '../shared/authority-cas.mjs'

test('room authority retries deterministic transition against latest state after CAS conflict', async () => {
  let version = 3
  let state = { score: 0 }
  let conflict = true
  const transitionTimes = []
  const result = await transactRoom({
    code: 'ABC123',
    userId: 'verified-user-uuid',
    commandId: 'cmd-1',
    now: 123456,
    load: async (code, userId) => {
      assert.equal(code, 'ABC123')
      assert.equal(userId, 'verified-user-uuid')
      return { id: 'room-uuid', state_version: version, state }
    },
    transition: ({ state: current, now }) => {
      transitionTimes.push(now)
      return ({
      status: 200,
      changed: true,
      state: { score: current.score + 1 },
      snapshot: { phase: 'seeking' },
      body: { ok: true },
      })
    },
    commit: async (input) => {
      if (conflict) {
        conflict = false
        state = { score: 9 }
        version++
        const error = new Error('state_version_conflict')
        error.status = 500
        error.detail = 'state_version_conflict'
        throw error
      }
      assert.equal(input.expectedStateVersion, version)
      assert.deepEqual(input.state, { score: 10 })
      state = input.state
      version++
      return { state_version: version, result: input.result }
    },
  })
  assert.equal(result.status, 200)
  assert.deepEqual(state, { score: 10 })
  assert.equal(version, 5)
  assert.deepEqual(transitionTimes, [123456, 123456])
})

test('viewer state adds room UUID without leaking aggregate fields', () => {
  const safe = viewerState('room-uuid', { code: 'ABC123', phase: 'seeking' })
  assert.deepEqual(safe, { code: 'ABC123', phase: 'seeking', roomId: 'room-uuid' })
  assert.equal(Object.hasOwn(safe, 'target'), false)
})
