import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createAuthority } from '../server/authority.mjs'

const { manifest: dataset, stations } = JSON.parse(
  await readFile(new URL('../public/data/stations.json', import.meta.url), 'utf8'),
)
const users = {
  host: '00000000-0000-4000-8000-000000000001',
  hider: '00000000-0000-4000-8000-000000000002',
}
const fixedNow = 1_800_000_000_000

async function hostedRequest({ rooms, userId, path, method = 'GET', body, expectedStatus }) {
  const authority = createAuthority({
    rooms,
    dataset,
    stations,
    verifiedUser: { id: userId, name: userId === users.host ? 'Host' : 'Hider' },
    clock: () => fixedNow,
    config: { QUESTION_COOLDOWN_MS: '1', HIDING_MS: '5000', ROUND_CAP_MS: '120000' },
    persist: async () => {},
  })
  const response = await authority.handleWeb(new Request(`https://game.test${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  }))
  const data = await response.json()
  assert.equal(response.status, expectedStatus, JSON.stringify(data))
  return { data, rooms: authority.rooms }
}

test('request-scoped Node authority preserves hosted create/join/gameplay/rejoin transitions', async () => {
  const created = await hostedRequest({
    rooms: {},
    userId: users.host,
    path: '/api/rooms',
    method: 'POST',
    body: { name: 'Host' },
    expectedStatus: 201,
  })
  const code = created.data.code
  const state = structuredClone(created.rooms[code])
  assert.equal(created.data.state.me.id, users.host)

  const joined = await hostedRequest({
    rooms: { [code]: state },
    userId: users.hider,
    path: `/api/rooms/${code}/join`,
    method: 'POST',
    body: { name: 'Hider' },
    expectedStatus: 201,
  })
  const hiderState = structuredClone(joined.rooms[code])
  assert.equal(joined.data.state.me.id, users.hider)

  const started = await hostedRequest({
    rooms: { [code]: hiderState },
    userId: users.host,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'start-1', type: 'start' },
    expectedStatus: 200,
  })
  let room = structuredClone(started.rooms[code])
  assert.equal(started.data.state.phase, 'hiding')

  const hiderId = room.activeHiderId
  const seekerId = room.players.find(player => player.id !== hiderId).id
  const hiderUser = hiderId === users.host ? users.host : users.hider
  const seekerUser = seekerId === users.host ? users.host : users.hider
  assert.equal(room.players.find(player => player.id === hiderUser)?.role, 'hider')
  const target = stations.find(station => station.borough === 'M')
  assert.equal(room.phase, 'hiding')
  assert.equal(room.deadline > fixedNow, true)
  assert.equal(stations.some(station => station.id === target.id), true)
  assert.deepEqual({
    hider: room.players.find(player => player.id === hiderUser)?.role,
    phase: room.phase,
    deadline: room.deadline,
    now: fixedNow,
    station: target.id,
  }, { hider: 'hider', phase: 'hiding', deadline: room.deadline, now: fixedNow, station: target.id })

  const locked = await hostedRequest({
    rooms: { [code]: room },
    userId: hiderUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'lock-1', type: 'lock', payload: { station: target.id } },
    expectedStatus: 200,
  })
  room = structuredClone(locked.rooms[code])
  assert.equal(locked.data.state.phase, 'seeking')

  const checkin = await hostedRequest({
    rooms: { [code]: room },
    userId: seekerUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'checkin-1', type: 'checkin', payload: { station: target.id } },
    expectedStatus: 200,
  })
  room = structuredClone(checkin.rooms[code])

  const radar = await hostedRequest({
    rooms: { [code]: room },
    userId: seekerUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'radar-1', type: 'radar', payload: { station: target.id, km: 0.5 } },
    expectedStatus: 200,
  })
  room = structuredClone(radar.rooms[code])
  assert.match(radar.data.state.answer, /^Yes/)

  const guess = await hostedRequest({
    rooms: { [code]: room },
    userId: seekerUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'guess-1', type: 'guess', payload: { station: target.id } },
    expectedStatus: 200,
  })
  room = structuredClone(guess.rooms[code])
  assert.equal(guess.data.state.phase, 'endgame')

  const hiderView = await hostedRequest({
    rooms: { [code]: room },
    userId: hiderUser,
    path: `/api/rooms/${code}`,
    expectedStatus: 200,
  })
  const captureRequested = await hostedRequest({
    rooms: { [code]: room },
    userId: seekerUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: {
      id: 'capture-request-1',
      type: 'capture',
      payload: { action: 'request', code: hiderView.data.state.captureCode },
    },
    expectedStatus: 200,
  })
  room = structuredClone(captureRequested.rooms[code])
  const captured = await hostedRequest({
    rooms: { [code]: room },
    userId: hiderUser,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'capture-confirm-1', type: 'capture', payload: { action: 'confirm' } },
    expectedStatus: 200,
  })
  room = structuredClone(captured.rooms[code])
  assert.equal(captured.data.state.phase, 'complete')

  const next = await hostedRequest({
    rooms: { [code]: room },
    userId: users.host,
    path: `/api/rooms/${code}/command`,
    method: 'POST',
    body: { id: 'next-1', type: 'next-round' },
    expectedStatus: 200,
  })
  room = structuredClone(next.rooms[code])
  assert.equal(next.data.state.roundNumber, 2)

  const rejoined = await hostedRequest({
    rooms: { [code]: room },
    userId: users.hider,
    path: `/api/rooms/${code}/join`,
    method: 'POST',
    body: { name: 'Ignored on reconnect' },
    expectedStatus: 200,
  })
  assert.equal(rejoined.data.playerId, users.hider)
  assert.equal(rejoined.data.state.me.id, users.hider)
})
