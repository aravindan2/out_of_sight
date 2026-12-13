/**
 * The deliberately small, checked-in Lower Manhattan rehearsal board.
 * Meetup information is explicitly virtual: no street-level point has been
 * vetted for this route.
 */
export const ROUTE_START_ID = '602'
export const ROUTE_CANDIDATE_IDS = Object.freeze(['327', '624', '628', '413', '329', '333', '107', '414'])
export const ROUTE_SEEKING_MS = 40 * 60 * 1000
export const ROUTE_CHOICE_MS = 20 * 1000
export const ROUTE_MEETUP_MS = 5 * 60 * 1000
export const ROUTE_MEETUP_NOTICE = 'Virtual rehearsal only — agree on a safe public meetup point in person; no physical meetup point has been vetted.'

const displayName = station => station.displayName || station.name

/** Return deterministic, truthful choices that narrow this exact route board. */
export function routeClueOptions(targetId, stations) {
  const board = ROUTE_CANDIDATE_IDS.map(id => stations.find(station => station.id === id)).filter(Boolean)
  const target = board.find(station => station.id === String(targetId))
  if (!target || board.length !== ROUTE_CANDIDATE_IDS.length) return []

  const options = []
  for (const referenceId of ['624', '107']) {
    const reference = stations.find(station => station.id === referenceId)
    if (!reference) continue
    for (const direction of ['north', 'south']) {
      const isTrue = direction === 'north' ? target.lat > reference.lat : target.lat < reference.lat
      const candidates = board.filter(station => (direction === 'north' ? station.lat > reference.lat : station.lat < reference.lat))
      if (!isTrue || candidates.length < 2 || candidates.length >= board.length) continue
      const text = `South of ${displayName(reference)}`.replace(/^South/, direction === 'north' ? 'North' : 'South')
      options.push({
        id: `${direction}-${referenceId}`,
        text,
        family: 'direction',
        referenceStation: referenceId,
        direction,
        candidateIds: candidates.map(station => station.id),
      })
    }
  }
  if (options.length < 2) {
    const routes = [...new Set(board.flatMap(station => station.services || []))].sort()
    for (const service of routes) {
      if (!target.services?.includes(service)) continue
      const candidates = board.filter(station => station.services?.includes(service))
      if (candidates.length < 2 || candidates.length >= board.length) continue
      const reference = stations.find(station => station.id === '624')
      options.push({
        id: `service-${service}`,
        text: `The ${service} train serves the hidden station; compare with ${displayName(reference)}.`,
        family: 'transit',
        referenceStation: reference.id,
        route: service,
        candidateIds: candidates.map(station => station.id),
      })
      if (options.length >= 2) break
    }
  }
  // Stable order is both a deterministic default and the order presented to
  // the hider. Distinct reference predicates remain distinct choices even if
  // their resulting candidate maps happen to coincide.
  return options.slice(0, 2)
}
