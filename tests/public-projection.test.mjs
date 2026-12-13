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

test('route realtime projection exposes only the public board and virtual meetup disclaimer', async () => {
  const { ROUTE_CANDIDATE_IDS, ROUTE_MEETUP_NOTICE, ROUTE_START_ID } = await import('../shared/route.mjs')
  const beforeReveal = publicRoomSnapshot({
    code: 'ROUTE01',
    mode: 'route',
    phase: 'clue_choice',
    target: '333',
    routeClueOptions: [{ id: 'secret', candidateIds: ['327', '333'] }],
    remaining: ROUTE_CANDIDATE_IDS,
  }, { dataset: { version: 'v1' }, stations: [], roomId: 'room-uuid' })
  assert.deepEqual(beforeReveal.route, { startStation: ROUTE_START_ID, candidateIds: ROUTE_CANDIDATE_IDS })
  assert.equal(Object.hasOwn(beforeReveal, 'target'), false)
  assert.equal(JSON.stringify(beforeReveal).includes('secret'), false)
  const afterGuess = publicRoomSnapshot({
    code: 'ROUTE01', mode: 'route', phase: 'endgame', target: '333', remaining: ['333'],
  }, { dataset: { version: 'v1' }, stations: [], roomId: 'room-uuid' })
  assert.equal(afterGuess.route.meetupNotice, ROUTE_MEETUP_NOTICE)
  assert.equal(Object.hasOwn(afterGuess, 'target'), false)
  assert.equal(Object.hasOwn(afterGuess, 'meetup'), false)
})
