import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createAuthority } from '../server/authority.mjs'
import { ROUTE_CANDIDATE_IDS, ROUTE_START_ID, routeClueOptions } from '../shared/route.mjs'

const { manifest: dataset, stations } = JSON.parse(await readFile(new URL('../public/data/stations.json', import.meta.url), 'utf8'))
const hostId = '00000000-0000-4000-8000-000000000011'
const hiderId = '00000000-0000-4000-8000-000000000012'

test('every bundled hiding station has two valid and distinct truthful clue choices', () => {
  for (const id of ROUTE_CANDIDATE_IDS) {
    const choices = routeClueOptions(id, stations)
    assert.equal(choices.length, 2, id)
    assert.notEqual(choices[0].id, choices[1].id)
    for (const choice of choices) {
      assert.ok(choice.text.includes(stations.find(station => station.id === choice.referenceStation).displayName))
      assert.ok(choice.candidateIds.includes(id))
      assert.ok(choice.candidateIds.length >= 2 && choice.candidateIds.length < ROUTE_CANDIDATE_IDS.length)
    }
  }
})

test('route mode keeps private clue choices secret, publishes one truthful choice, and defaults on timeout', async () => {
  let now = 1_800_000_000_000
  const authority = createAuthority({
    rooms: {}, dataset, stations, clock: () => now,
    config: { CAPTURE_CODE_MS: '60000' },
  })
  const hostSession = await (await authority.handleWeb(new Request('https://game.test/api/session', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Host', playerId: hostId }),
  }))).json()
  const hiderSession = await (await authority.handleWeb(new Request('https://game.test/api/session', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Hider', playerId: hiderId }),
  }))).json()
  const call = async (userId, path, method = 'POST', body = {}) => {
    const response = await authority.handleWeb(new Request(`https://game.test${path}`, {
      method, headers: { 'content-type': 'application/json', 'x-session-token': userId === hostId ? hostSession.session.token : hiderSession.session.token }, body: method === 'POST' ? JSON.stringify(body) : undefined,
    }))
    const data = await response.json()
    assert.ok(response.status < 400, JSON.stringify(data))
    return data
  }
  const created = await call(hostId, '/api/rooms', 'POST', { name: 'Host' })
  const code = created.code
  await call(hiderId, `/api/rooms/${code}/join`, 'POST', { name: 'Hider' })
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'mode', type: 'configure-route', payload: { mode: 'route' } })
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'start', type: 'start' })
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'union-checkin', type: 'checkin', payload: { station: ROUTE_START_ID } })
  await call(hiderId, `/api/rooms/${code}/command`, 'POST', { id: 'lock', type: 'lock', payload: { station: '333' } })

  let hider = (await call(hiderId, `/api/rooms/${code}`, 'GET')).state
  let seeker = (await call(hostId, `/api/rooms/${code}`, 'GET')).state
  assert.equal(hider.phase, 'clue_choice')
  assert.equal(hider.clueOptions.length, 2)
  assert.equal(hider.target, '333')
  assert.equal(seeker.target, undefined)
  assert.equal(seeker.clueOptions, undefined)
  for (const option of hider.clueOptions) {
    assert.ok(option.candidateIds.includes('333'))
    assert.ok(option.candidateIds.length >= 2 && option.candidateIds.length < ROUTE_CANDIDATE_IDS.length)
  }
  assert.equal(JSON.stringify(seeker).includes('south-624'), false)
  const choice = hider.clueOptions.find(option => option.id === 'south-624')
  assert.equal(choice.candidateIds.length, 6)
  await call(hiderId, `/api/rooms/${code}/command`, 'POST', { id: 'choose', type: 'choose-clue', payload: { optionId: choice.id } })
  seeker = (await call(hostId, `/api/rooms/${code}`, 'GET')).state
  assert.equal(seeker.phase, 'seeking')
  assert.deepEqual(seeker.remaining, choice.candidateIds)
  assert.equal(seeker.clues.length, 1)
  assert.equal(seeker.clues[0].answer.includes('Chambers St/WTC'), true)
  assert.equal(seeker.target, undefined)
  assert.equal(seeker.route.meetupNotice, undefined)

  // A separate route room verifies deterministic timeout publishing.
  const room = authority.rooms[code]
  room.phase = 'clue_choice'
  room.deadline = now + 1
  room.routeClueOptions = hider.clueOptions
  now += 2
  const afterTimeout = (await call(hostId, `/api/rooms/${code}`, 'GET')).state
  assert.equal(afterTimeout.phase, 'seeking')
  assert.deepEqual(afterTimeout.remaining, hider.clueOptions[0].candidateIds)

  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'candidate-checkin', type: 'checkin', payload: { station: '327' } })
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'wrong-guess', type: 'guess', payload: { station: '327' } })
  seeker = (await call(hostId, `/api/rooms/${code}`, 'GET')).state
  assert.equal(seeker.guesses, 2)
  assert.equal(seeker.phase, 'seeking')
  now += 15_000
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'target-checkin', type: 'checkin', payload: { station: '333' } })
  await call(hostId, `/api/rooms/${code}/command`, 'POST', { id: 'correct-guess', type: 'guess', payload: { station: '333' } })
  seeker = (await call(hostId, `/api/rooms/${code}`, 'GET')).state
  hider = (await call(hiderId, `/api/rooms/${code}`, 'GET')).state
  assert.equal(seeker.phase, 'endgame')
  assert.equal(seeker.target, '333')
  assert.match(seeker.route.meetupNotice, /Virtual rehearsal only/)
  assert.equal(seeker.route.meetupNotice.includes('street'), false)
  await call(hostId, `/api/rooms/${code}/command`, 'POST', {
    id: 'capture-request', type: 'capture', payload: { action: 'request', code: hider.captureCode },
  })
  await call(hiderId, `/api/rooms/${code}/command`, 'POST', { id: 'capture-confirm', type: 'capture', payload: { action: 'confirm' } })
  assert.equal((await call(hostId, `/api/rooms/${code}`, 'GET')).state.phase, 'complete')
})
