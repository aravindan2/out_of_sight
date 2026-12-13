import { ROUTE_CANDIDATE_IDS, ROUTE_START_ID } from './route.mjs'

export const PHYSICAL_DEMO_BOARD = Object.freeze([ROUTE_START_ID, ...ROUTE_CANDIDATE_IDS])
export const PHYSICAL_DEMO_ROUND_MS = 40 * 60 * 1000
export const PHYSICAL_DEMO_EDGE_MS = 30_000
export const PHYSICAL_DEMO_CLUE_BUDGET = 3

// This is a deliberately simulated topology, not a claim about real service.
export function physicalDemoGraph(stations) {
  const board = PHYSICAL_DEMO_BOARD.map(id => stations.find(station => station.id === id)).filter(Boolean)
  return board.map(station => ({
    id: station.id,
    name: station.displayName || station.name,
    connections: board.filter(other => other.id !== station.id &&
      station.services?.some(service => other.services?.includes(service)))
      .map(other => other.id),
  }))
}
