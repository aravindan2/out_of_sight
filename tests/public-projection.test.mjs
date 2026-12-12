import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicRoomSnapshot, withRoomIdentity } from '../shared/public-projection.mjs'

test('realtime projection is member-safe, allowlisted, and contains camelCase roomId', () => {
  const snapshot = publicRoomSnapshot({
    code: 'ABC123',
    phase: 'seeking',
    target: 'secret-target',
    captureCode: '123456',
    remaining: ['a', 'b'],
    clues: [{ seq: 1, type: 'RADAR', answer: 'No', hiddenDetail: 'private' }],
    events: [{ seq: 1, type: 'RADAR', answer: 'No', hiddenDetail: 'private' }],
  }, {
    roomId: 'room-uuid',
    dataset: { version: 'v1' },
    stations: [{ id: 'a' }],
  })
  assert.equal(snapshot.roomId, 'room-uuid')
  assert.equal(Object.hasOwn(snapshot, 'target'), false)
  assert.equal(Object.hasOwn(snapshot, 'captureCode'), false)
  assert.equal(Object.hasOwn(snapshot.events[0], 'hiddenDetail'), false)
  assert.equal(Object.hasOwn(withRoomIdentity('room-uuid', { phase: 'seeking' }), 'authority'), false)
})
