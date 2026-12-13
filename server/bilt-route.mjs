import { createHash } from 'node:crypto'

export const BILT_BOARD = ['327', '624', '628', '413', '329', '333', '107', '414']
export const BILT_MEETUPS = {
  '327': 'Chambers St and West Broadway, at the Chambers St (1/2/3) station sign',
  '624': 'Chambers St and Church St, at the Chambers St (A/C) station sign',
  '628': 'Fulton St and Broadway, outside the Fulton Center entrance',
  '413': 'Broadway and Rector St, at the Wall St (4/5) station sign',
  '329': 'Rector St and Greenwich St, at the Rector St (1) station sign',
  '333': 'William St and Pine St, at the Wall St (2/3) station sign',
  '107': 'Broad St and Exchange Pl, by the Broad St (J/Z) station',
  '414': 'Bowling Green, outside the subway entrance in front of the Alexander Hamilton U.S. Custom House',
}
export const BILT_START = '602'
export const BILT_ROUND_MS = 40 * 60_000

export const pairHash = code => createHash('sha256').update(code).digest('hex')

export function routeClueOptions(stations, target) {
  const board = BILT_BOARD.map(id => stations.find(station => station.id === id))
  if (board.some(station => !station)) return []
  const geography = [['624', 'Chambers St/WTC'], ['107', 'Broad St'], ...board
    .filter(station => !['624', '107'].includes(station.id))
    .map(station => [station.id, station.displayName || station.name])]
    .flatMap(([id, name]) => {
      const { lat } = board.find(station => station.id === id)
      return [
        { answer: `South of ${name}`, test: station => station.lat < lat },
        { answer: `North of ${name}`, test: station => station.lat > lat },
      ]
    })
  const services = [...new Set(board.flatMap(station => station.services))].sort()
  const transit = [true, false].flatMap(served => services.map(service => ({
    answer: `The ${service} train ${served ? 'stops' : 'does not stop'} there`,
    test: station => station.services.includes(service) === served,
  })))
  const narrow = (predicate, ids) => {
    const remaining = board.filter(station => ids.includes(station.id) && predicate.test(station)).map(station => station.id)
    return remaining.includes(target) && remaining.length >= 2 && remaining.length < ids.length
      ? { answer: predicate.answer, remaining } : null
  }
  const choices = []
  for (const predicate of [...geography, ...transit]) {
    const free = narrow(predicate, BILT_BOARD)
    if (!free || choices.some(choice => choice.remaining.join() === free.remaining.join())) continue
    const second = [...transit, ...geography].map(candidate => narrow(candidate, free.remaining)).find(Boolean)
    if (second) choices.push({ ...free, second })
    if (choices.length === 2) break
  }
  return choices
}

export function publishRouteClue(room, clue, by, now, version) {
  room.remaining = clue.remaining
  room.answer = clue.answer
  const event = {
    seq: ++room.seq, type: 'ROUTE_CLUE', at: new Date(now).toISOString(), by,
    answer: clue.answer, candidateCount: clue.remaining.length,
    snapshotRemaining: clue.remaining, snapshotVersion: version,
  }
  room.events.push(event)
  room.clues.push(event)
}
