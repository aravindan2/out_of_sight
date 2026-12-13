import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAuthority } from '../server/authority.mjs'
import { HIDER_CARDS } from '../shared/hider-cards.mjs'

const { stations, manifest: dataset } = JSON.parse(readFileSync(new URL('../public/data/stations.json', import.meta.url)))

test('private deck, all five card effects, full-hand discard and expiry', async () => {
  const rooms = {}
  let now = 10_000
  let id = 0
  const call = async (user, path, body) => {
    const authority = createAuthority({ rooms, stations, dataset, clock: () => now,
      verifiedUser: { id: user, name: user }, config: { ROUND_CAP_MS: '600000', QUESTION_COOLDOWN_MS: '1' } })
    const response = await authority.handleWeb(new Request(`https://example.test/api/rooms${path}`, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    }))
    return { status: response.status, ...await response.json() }
  }
  const { code } = await call('Seeker', '', { name: 'Seeker' })
  await call('Hider', `/${code}/join`, { name: 'Hider' })
  const command = (who,type,payload={}) => call(who,`/${code}/command`,{id:String(++id),type,payload})
  const read = who => call(who,`/${code}`)
  assert.equal((await command('Seeker','start')).status,200)
  const room = rooms[code]
  for (const card of HIDER_CARDS) assert.equal(room.cardDeck.filter(value=>value===card).length,4)
  room.cardDeck = ['Signal Jam','Short Range','Line Lock','Time Toll','Second Chance','Signal Jam','Line Lock']
  const station = stations.find(item=>item.services.length)
  await command('Hider','lock',{station:station.id})
  await command('Seeker','checkin',{station:station.id})
  const radar = km => command('Seeker','radar',{station:station.id,km})
  const transit = () => command('Seeker','transit',{station:station.id,route:station.services[0]})
  const play = card => command('Hider','play-card',{card})
  const keep = (index,discard) => command('Hider','resolve-card-draw',{keep:String(index),...(discard?{discard}:{})})
  assert.equal((await radar(0.5)).status,200)
  assert.equal((await play('Signal Jam')).status,200)
  assert.match((await transit()).error,/Signal Jam/)
  now += 60_000
  assert.equal((await transit()).status,200)
  assert.deepEqual((await read('Hider')).state.cardOffer,['Short Range','Line Lock'])
  const seeker = (await read('Seeker')).state
  assert.equal(seeker.hand,undefined)
  assert.equal(seeker.cardOffer,undefined)
  assert.equal(seeker.cardDeck,undefined)
  assert.equal((await keep(0)).status,200)
  assert.equal((await play('Short Range')).status,200)
  now++
  assert.match((await radar(2)).error,/Short Range/)
  now++
  assert.equal((await radar(1)).status,200)
  assert.equal((await play('Time Toll')).status,409)
  now += 120_000
  assert.equal((await play('Time Toll')).status,200)
  assert.match((await radar(1)).error,/Time Toll/)
  now += 30_001
  assert.equal((await radar(1)).status,200)
  assert.equal((await play('Second Chance')).status,200)
  assert.deepEqual((await read('Hider')).state.cardOffer,['Signal Jam','Line Lock'])
  assert.equal((await keep(1)).status,200)
  assert.equal((await play('Line Lock')).status,200)
  assert.match((await transit()).error,/Line Lock/)
  now++
  assert.equal((await radar(1)).status,200)
  room.hand=['Signal Jam','Short Range','Time Toll'];room.cardDeck=['Line Lock']
  now++
  assert.equal((await radar(1)).status,200)
  assert.equal((await keep(0)).status,409)
  assert.equal((await keep(0,'Time Toll')).status,200)
  assert.deepEqual((await read('Hider')).state.hand,['Signal Jam','Short Range','Line Lock'])
})
