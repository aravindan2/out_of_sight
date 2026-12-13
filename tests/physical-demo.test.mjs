import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createAuthority } from '../server/authority.mjs'
import { PHYSICAL_DEMO_EDGE_MS, physicalDemoGraph } from '../shared/physical-demo.mjs'
import { publicRoomSnapshot } from '../shared/public-projection.mjs'

const { stations, manifest: dataset } = JSON.parse(readFileSync(new URL('../public/data/stations.json', import.meta.url)))

function pathBetween(graph, from, to) {
  const queue = [[from]], seen = new Set([from])
  while (queue.length) {
    const path = queue.shift()
    if (path.at(-1) === to) return path
    for (const next of graph.find(node => node.id === path.at(-1))?.connections || []) {
      if (!seen.has(next)) { seen.add(next); queue.push([...path, next]) }
    }
  }
  throw new Error(`No simulated path from ${from} to ${to}`)
}

function distanceMeters(a, b) {
  const radians = n => n * Math.PI / 180
  const halfLat = radians(a.lat - b.lat) / 2, halfLon = radians(a.lon - b.lon) / 2
  const h = Math.sin(halfLat) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(halfLon) ** 2
  return 12_742_017.6 * Math.asin(Math.sqrt(h))
}

async function fixture() {
  const rooms = {}
  let now = 100_000
  const send = async (user, path, body) => {
    const authority = createAuthority({ rooms, stations, dataset, clock: () => now, verifiedUser: { id: user, name: user } })
    const response = await authority.handleWeb(new Request(`https://test.local/api/rooms${path}`, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    }))
    return { status: response.status, ...await response.json() }
  }
  const code = (await send('Host', '', { route: 'physical-demo' })).code
  await send('Guest', `/${code}/join`, {})
  const command = (user, type, payload = {}) =>
    send(user, `/${code}/command`, { id: randomUUID(), type, payload })
  const view = user => send(user, `/${code}`)
  return { rooms, code, command, view, tick: ms => { now += ms }, currentTime: () => now }
}

test('two simulated rounds preserve privacy, validate actions, rotate roles, and score capture/expiry', async () => {
  const { rooms, code, command, view, tick, currentTime } = await fixture()
  assert.equal((await command('Host', 'configure-physical-demo')).status, 200)
  assert.equal((await command('Host', 'start')).status, 409)
  assert.equal((await command('Host', 'physical-ready')).status, 200)
  assert.equal((await command('Host', 'physical-ready')).status, 200)
  assert.equal((await command('Guest', 'start')).status, 409)
  await command('Guest', 'physical-ready')
  const firstStart = await command('Host', 'start')
  assert.equal(firstStart.state.phase, 'hiding')
  assert.equal(firstStart.state.physicalDemo.location, '602')
  assert.equal((await command('Host', 'physical-clue', { km: 0.5 })).status, 409, 'clue is unavailable before lock')
  assert.equal((await command('Guest', 'physical-lock')).status, 409, 'cannot lock at start')
  assert.equal((await command('Guest', 'physical-guess', { station: '333' })).status, 409, 'seeker cannot guess before lock')

  let hider = await view('Guest')
  let graph = hider.state.physicalDemo.board
  const firstTarget = graph.find(node => node.id !== '602' && node.connections.includes('602')).id
  assert.equal((await command('Guest', 'physical-move', { station: 'not-on-board' })).status, 409)
  await command('Guest', 'physical-move', { station: firstTarget })
  const during = (await view('Host')).state.physicalDemo
  assert.equal(during.location, '602')
  assert.equal(during.movement, null, 'seeker cannot see hider movement')
  const publicEvents = (await view('Host')).state.events
  assert.equal(publicEvents.some(event => event.type === 'PHYSICAL_MOVEMENT_STARTED'), false)
  tick(PHYSICAL_DEMO_EDGE_MS)
  await command('Guest', 'physical-lock')
  assert.equal((await view('Host')).state.events.some(event => event.type === 'HIDER_LOCKED'), false)
  const seekerState = (await view('Host')).state
  assert.equal(seekerState.target, undefined)
  assert.equal(seekerState.physicalDemo.locked, true)
  assert.equal((await command('Host', 'physical-guess', { station: firstTarget })).status, 409, 'guess requires arrival')

  graph = seekerState.physicalDemo.board
  const targetStation = stations.find(station => station.id === firstTarget)
  const reference = graph.map(node => stations.find(station => station.id === node.id))
    .filter(station => station.id !== firstTarget && distanceMeters(station, targetStation) <= 500)
    .find(station => graph.filter(node => node.id !== '602' && distanceMeters(stations.find(candidate => candidate.id === node.id), station) <= 1000).length < 8)
  assert.ok(reference, 'fixture has a board reference that narrows the target set')
  let route = pathBetween(graph, '602', reference.id)
  for (const [index, next] of route.slice(1).entries()) {
    await command('Host', 'physical-move', { station: next })
    if (index === 0) assert.equal((await command('Host', 'physical-clue', { km: 0.5 })).status, 409, 'clue requires completed arrival')
    tick(PHYSICAL_DEMO_EDGE_MS)
  }
  assert.equal((await command('Host', 'physical-clue', { km: 99 })).status, 409, 'invalid range is rejected')
  const clue = await command('Host', 'physical-clue', { km: 0.5 })
  assert.equal(clue.status, 200)
  assert.equal(clue.state.clues[0].type, 'PHYSICAL_CLUE')
  assert.equal(clue.state.clues[0].previousCandidateCount, 8)
  assert.ok(clue.state.clues[0].candidateCount < 8)
  assert.equal(clue.state.physicalDemo.cluesRemaining, 2)
  assert.ok(clue.state.remaining.includes(firstTarget), 'conservative clue filtering preserves the hidden station')
  assert.equal(clue.state.target, undefined)
  assert.doesNotMatch(clue.state.clues[0].answer, /exact distance|meters away/i)
  const replay = publicRoomSnapshot(rooms[code], { dataset, stations })
  assert.equal(replay.clues[0].previousCandidateCount, 8)
  assert.equal(replay.clues[0].candidateCount, clue.state.clues[0].candidateCount)
  assert.equal(Object.hasOwn(replay.results || {}, 'target'), false)
  assert.equal(replay.events.some(event => event.type === 'PHYSICAL_MOVEMENT_STARTED'), false)
  assert.equal((await command('Host', 'physical-clue', { km: 0.5 })).status, 409, 'cooldown blocks an immediate clue')
  tick(5_000)
  await command('Host', 'physical-clue', { km: 1 })
  tick(5_000)
  const lastClue = await command('Host', 'physical-clue', { km: 2 })
  assert.equal(lastClue.state.physicalDemo.cluesRemaining, 0)
  assert.equal((await command('Host', 'physical-clue', { km: 5 })).status, 409, 'clue budget is enforced')
  const wrong = graph.find(node => node.id !== '602' && node.id !== firstTarget && node.id !== reference.id).id
  assert.equal((await command('Host', 'physical-guess', { station: wrong })).status, 409, 'wrong-station guess rejected')
  assert.equal((await view('Host')).state.guesses, 3)
  route = pathBetween(graph, reference.id, firstTarget)
  for (const next of route.slice(1)) {
    await command('Host', 'physical-move', { station: next })
    tick(PHYSICAL_DEMO_EDGE_MS)
  }
  assert.equal((await command('Host', 'physical-guess', { station: firstTarget })).status, 200)
  assert.match((await view('Host')).state.physicalDemo.meetup.notice, /has been verified/)
  const captureCode = (await view('Guest')).state.captureCode
  assert.equal((await command('Host', 'capture', { action: 'request', code: captureCode })).status, 200)
  const caught = await command('Guest', 'capture', { action: 'confirm' })
  assert.equal(caught.state.result, 'captured')
  assert.equal(caught.state.score, Math.floor((currentTime() - rooms[code].physicalDemo.lockedAt) / 1000), 'score measures lock-to-mutual-capture duration')
  assert.equal(caught.state.standings.length, 2)
  assert.equal((await command('Host', 'next-round')).state.phase, 'lobby')
  const roundTwo = await view('Host')
  assert.equal(roundTwo.state.me.role, 'hider')
  assert.equal(roundTwo.state.physicalDemo.location, '602')
  assert.equal(roundTwo.state.physicalDemo.ready, false)
  await command('Host', 'physical-ready')
  await command('Guest', 'physical-ready')
  await command('Host', 'start')
  const secondHider = await view('Host')
  const secondTarget = secondHider.state.physicalDemo.board.find(node => node.id !== '602' && node.connections.includes('602')).id
  await command('Host', 'physical-move', { station: secondTarget })
  tick(PHYSICAL_DEMO_EDGE_MS)
  await command('Host', 'physical-lock')
  const active = (await view('Guest')).state
  tick(active.deadline - currentTime() + 5 * 60_000)
  const expired = (await view('Guest')).state
  assert.equal(expired.result, 'survived')
  assert.equal(expired.score, 2370, 'expiry score measures lock-to-deadline')
  assert.equal(expired.sessionComplete, true)
  assert.equal(expired.standings.find(row => row.playerId === 'Guest').rounds, 1)
  assert.equal(expired.standings.find(row => row.playerId === 'Host').rounds, 1)
  assert.equal(rooms[code].roundHistory.length, 2)
  assert.equal((await command('Host', 'physical-move', { station: secondTarget })).status, 409)
})
