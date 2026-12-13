import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createAuthority } from '../server/authority.mjs'
import { BILT_BOARD, pairHash, routeClueOptions } from '../server/bilt-route.mjs'
import { checkoutStatus } from '../server/bilt-checkout.mjs'
import { publicRoomSnapshot } from '../shared/public-projection.mjs'

const { stations, manifest: dataset } = JSON.parse(readFileSync(new URL('../public/data/stations.json', import.meta.url)))

async function rehearsal() {
  const rooms = {}
  let now = 10_000
  let code
  const send = async (user, path, body, trustedBilt = false, id = randomUUID()) => {
    const authority = createAuthority({
      rooms, stations, dataset, clock: () => now, trustedBilt,
      verifiedUser: { id: user, name: user },
    })
    const payload = path.endsWith('/command') ? { id, ...body } : body
    const response = await authority.handleWeb(new Request(`https://test.local/api/rooms${path}`, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(payload) : undefined,
    }))
    return { status: response.status, ...await response.json() }
  }
  code = (await send('seeker', '', { route: 'bilt' })).code
  assert.equal((await send('hider', `/${code}/join`, {})).status, 201)
  assert.equal((await send('third', `/${code}/join`, {})).status, 409)
  const command = (user, type, payload = {}, trusted = false, id) =>
    send(user, `/${code}/command`, { type, payload }, trusted, id)
  const view = user => send(user, `/${code}`)
  assert.equal((await command('seeker', 'start')).status, 409)
  assert.equal((await command('hider', 'bilt-prepare', { station: '602' })).status, 409)
  const locked = await command('hider', 'bilt-prepare', { station: '333' })
  assert.equal(locked.status, 200)
  assert.equal((await command('hider', 'bilt-prepare', { station: '628' })).status, 409)
  const repeatedLock = await command('hider', 'bilt-prepare', { station: '333' })
  assert.equal(repeatedLock.status, 200)
  assert.equal(repeatedLock.state.seq, locked.state.seq)
  assert.equal((await view('hider')).state.target, '333')
  assert.equal((await view('seeker')).state.target, undefined)
  await command('seeker', 'bilt-prepare', { station: '602' })
  assert.equal((await command('seeker', 'start')).state.phase, 'clue_choice')
  assert.equal((await view('hider')).state.bilt.options.length, 2)
  const { state } = await view('seeker')
  assert.equal(state.bilt.options, undefined)
  assert.equal(state.target, undefined)
  assert.equal(state.bilt.meetup, undefined)
  return { command, view, room: rooms[code], tick: time => { now += time } }
}

test('all hiding stations have two truthful free choices and valid follow-up clues', () => {
  for (const target of BILT_BOARD) {
    const options = routeClueOptions(stations, target)
    assert.equal(options.length, 2)
    for (const choice of options) {
      assert.ok(choice.remaining.includes(target) && choice.second.remaining.includes(target))
      assert.ok(choice.remaining.length < BILT_BOARD.length)
      assert.ok(choice.second.remaining.length < choice.remaining.length && choice.second.remaining.length >= 2)
    }
  }
})

test('first Bilt clue shows the board reduction and awards one private Cold Trail card', async () => {
  const { command, view, tick } = await rehearsal()
  await command('hider', 'bilt-clue', { choice: 'first' })
  const { state } = await view('seeker')
  assert.equal(state.bilt.previousCandidateCount, 8)
  assert.equal(state.bilt.candidateCount, 6)
  assert.equal(state.bilt.coldTrailReady, false)
  assert.equal((await view('hider')).state.bilt.coldTrailReady, true)
  assert.equal((await command('seeker', 'play-card', { card: 'Cold Trail' })).status, 409)
  assert.equal((await command('hider', 'play-card', { card: 'Cold Trail' })).status, 200)
  assert.equal((await command('hider', 'play-card', { card: 'Cold Trail' })).status, 409)
  assert.equal((await command('seeker', 'checkin', { station: '333' })).status, 200)
  assert.equal((await command('seeker', 'guess', { station: '333' })).status, 409)
  assert.equal((await view('seeker')).state.guesses, 3)
  tick(10_000)
  assert.equal((await command('seeker', 'guess', { station: '333' })).state.phase, 'endgame')
})

test('free clue defaults on timeout and supports a complete catch without Bilt', async () => {
  const { command, view, tick } = await rehearsal()
  tick(20_000)
  const { state } = await view('seeker')
  assert.equal(state.clues[0].answer, 'South of Chambers St/WTC')
  assert.equal(state.remaining.length, 6)
  assert.equal((await command('seeker', 'transit', { route: '2' })).status, 409)
  await command('seeker', 'checkin', { station: '628' })
  assert.equal((await command('seeker', 'guess', { station: '628' })).state.guesses, 2)
  await command('seeker', 'checkin', { station: '333' })
  assert.equal((await command('seeker', 'guess', { station: '333' })).status, 409)
  tick(15_000)
  const correct = await command('seeker', 'guess', { station: '333' })
  assert.match(correct.state.bilt.meetup, /William St and Pine St/)
  assert.equal(correct.state.captureCode, undefined)
  const { captureCode } = (await view('hider')).state
  await command('seeker', 'capture', { action: 'request', code: captureCode })
  assert.equal((await command('hider', 'capture', { action: 'confirm' })).state.result, 'captured')
})

test('only a trusted matching checkout unlocks the Wall St follow-up once', async () => {
  const { command, view, room } = await rehearsal()
  await command('hider', 'bilt-clue', { choice: 'first' })
  await command('seeker', 'bilt-open')
  const pair = 'a'.repeat(48)
  await command('seeker', 'bilt-pair', { hash: pairHash(pair) })
  assert.equal((await command('seeker', 'bilt-venue', { pair, venue: 'Example' })).status, 409)
  assert.equal((await command('seeker', 'bilt-venue', { pair, venue: 'Example' }, true)).status, 200)
  assert.equal((await command('seeker', 'bilt-venue', { pair, venue: 'Changed' }, true)).status, 409)
  await command('seeker', 'bilt-arrive')
  const checkout = (status, payload = {}, trusted = true, id) =>
    command('seeker', 'bilt-checkout', { status, order: 'order-a', ...payload }, trusted, id)
  await checkout('reserved', { integration: 'staging' })
  await checkout('reserved', { order: 'order-b', integration: 'staging' })
  await checkout('pending', { session: 'session-a', launchCode: 'private-launch' })
  assert.equal((await checkout('confirmed', { payment: 'private-payment' }, false, 'confirm-a')).status, 409)
  const before = (await view('seeker')).state
  assert.equal(before.clues.length, 1)
  const snapshot = JSON.stringify(publicRoomSnapshot(room, { dataset, stations }))
  assert.doesNotMatch(snapshot, /private-launch|session-a|order-a|The 2 train stops there|William St and Pine St/)
  const confirmed = await checkout('confirmed', { payment: 'private-payment' }, true, 'confirm-a')
  assert.deepEqual(confirmed.state.remaining, ['628', '333'])
  assert.equal(confirmed.state.clues[1].answer, 'The 2 train stops there')
  assert.equal((await checkout('confirmed', { payment: 'private-payment' }, true, 'confirm-a')).state.clues.length, 2)
  assert.equal((await view('hider')).state.bilt.mission, 'unlocked')
  assert.doesNotMatch(JSON.stringify(confirmed.state), /private-launch|private-payment|session-a|order-a/)
})

test('expired attempts can be replaced and late verified payment cannot change a finished round', async () => {
  const { command, tick, view, room } = await rehearsal()
  await command('hider', 'bilt-clue', { choice: 'first' })
  await command('seeker', 'bilt-open')
  const pair = 'b'.repeat(48)
  await command('seeker', 'bilt-pair', { hash: pairHash(pair) })
  await command('seeker', 'bilt-venue', { pair, venue: 'Example' }, true)
  await command('seeker', 'bilt-arrive')
  const checkout = (status, order, other = {}) => command('seeker', 'bilt-checkout', { status, order, ...other }, true)
  await checkout('reserved', 'first', { integration: 'staging' })
  await checkout('pending', 'first', { session: 'first-session' })
  await checkout('expired', 'first')
  await checkout('reserved', 'second', { integration: 'staging' })
  await checkout('pending', 'second', { session: 'second-session' })
  tick(40 * 60_000)
  await checkout('confirmed', 'second', { payment: 'receipt' })
  const { state } = await view('seeker')
  assert.equal(state.clues.length, 1)
  assert.equal(state.result, 'survived')
  assert.equal(room.bilt.attempt.status, 'confirmed')
  assert.equal(room.bilt.attemptHistory[0].status, 'expired')
})

test('checkout requires all verified provider fields', () => {
  const attempt = { session: 's', order: 'o', subtotalCents: 100, currency: 'USD' }
  const response = {
    sessionId: 's', orderId: 'o', status: 'COMPLETED', paymentStatus: 'PAID',
    amounts: { subtotalCents: 100, currency: 'USD' }, checkoutPaymentId: 'p',
  }
  assert.equal(checkoutStatus(response, attempt), 'confirmed')
  for (const field of ['sessionId', 'orderId', 'amounts']) {
    assert.equal(checkoutStatus({ ...response, [field]: undefined }, attempt), 'unverified')
  }
  for (const field of ['status', 'paymentStatus', 'checkoutPaymentId']) {
    assert.equal(checkoutStatus({ ...response, [field]: undefined }, attempt), 'pending')
  }
  assert.equal(checkoutStatus(response, attempt, 'different-merchant'), 'unverified')
})

test('a canceled Bilt checkout leaves the free clue and direct guessing available', async () => {
  const { command, view } = await rehearsal()
  await command('hider', 'bilt-clue', { choice: 'first' })
  await command('seeker', 'bilt-open')
  const pair = 'c'.repeat(48)
  await command('seeker', 'bilt-pair', { hash: pairHash(pair) })
  await command('seeker', 'bilt-venue', { pair, venue: 'Example' }, true)
  await command('seeker', 'bilt-arrive')
  const checkout = (status, extra = {}) =>
    command('seeker', 'bilt-checkout', { status, order: 'canceled-order', ...extra }, true)
  await checkout('reserved', { integration: 'staging' })
  await checkout('pending', { session: 'canceled-session' })
  await checkout('canceled')
  const { state } = await view('seeker')
  assert.equal(state.bilt.checkout, 'canceled')
  assert.equal(state.clues.length, 1)
  assert.equal(state.remaining.length, 6)
  await command('seeker', 'checkin', { station: '333' })
  assert.equal((await command('seeker', 'guess', { station: '333' })).state.phase, 'endgame')
})
