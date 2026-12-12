import { useMemo, useState } from 'react'

export type ReplayEvent = {
  seq: number
  type: string
  round?: number
  by?: string
  family?: string
  answer?: string
  referenceStation?: string
  radiusMeters?: number
  direction?: string
  route?: string
  yes?: boolean
  candidateCount?: number
  snapshotVersion?: string
  snapshotRemaining?: string[]
  snapshotExcluded?: string[]
}

type ReplayStation = { id: string; lat: number; lon: number }

function summary(event: ReplayEvent): string {
  const type = event.type.toUpperCase()
  if (['RADAR', 'DIRECTION', 'TRANSIT'].includes(type)) {
    const question = event.family === 'radar'
      ? `Radar · ${event.radiusMeters ? `${event.radiusMeters} m` : 'distance'}`
      : event.family === 'direction'
        ? `Direction · ${event.direction || 'direction'}`
        : `Transit · ${event.route || 'service'}`
    return `${question}${event.referenceStation ? ` from ${event.referenceStation}` : ''}: ${event.answer || (event.yes ? 'Yes' : 'No')}`
  }
  if (type === 'LASSO') return 'A manual area exclusion was applied.'
  if (type === 'UNDO') return 'A manual area exclusion was undone.'
  if (type === 'CHECKIN') return 'A player checked in at a reference station.'
  if (type === 'LOCK') return 'The hider locked in their station.'
  if (type === 'START') return 'The round started.'
  if (type === 'CARD') return 'A card was played.'
  return 'A public room event occurred.'
}

function StepMap({ stations, event }: { stations: ReplayStation[]; event: ReplayEvent }) {
  if (!event.snapshotRemaining || !event.snapshotExcluded) return <p className="replay-map-unavailable">This event predates replay snapshots; its geographic state is unavailable.</p>
  const latitudes = stations.map(station => station.lat)
  const longitudes = stations.map(station => station.lon)
  const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes)
  const minLon = Math.min(...longitudes), maxLon = Math.max(...longitudes)
  const x = (lon: number) => 8 + ((lon - minLon) / (maxLon - minLon)) * 284
  const y = (lat: number) => 8 + ((maxLat - lat) / (maxLat - minLat)) * 184
  const remaining = new Set(event.snapshotRemaining)
  const excluded = new Set(event.snapshotExcluded)
  return <div className="replay-geography">
    <svg className="replay-map" viewBox="0 0 300 200" role="img" aria-label={`Public station candidate snapshot after ${event.type.toLowerCase()}`}>
      {stations.map(station => <circle key={station.id} cx={x(station.lon)} cy={y(station.lat)} r={remaining.has(station.id) ? 2.4 : 1.6} className={excluded.has(station.id) ? 'replay-dot excluded' : remaining.has(station.id) ? 'replay-dot candidate' : 'replay-dot filtered'} />)}
    </svg>
    <small className="replay-map-legend"><span>● Candidates</span><span>● Manual exclusions</span><span>● Filtered out</span></small>
  </div>
}

export default function Replay({ events, round, datasetVersion, stations }: {
  events: ReplayEvent[]
  round: number
  datasetVersion: string
  stations: ReplayStation[]
}) {
  const publicEvents = useMemo(() => {
    const ordered = events.filter(event => Number.isFinite(event.seq)).slice().sort((a, b) => a.seq - b.seq)
    let start = -1
    for (let index = ordered.length - 1; index >= 0; index--) {
      const event = ordered[index]
      if (event.type === 'ROUND_STARTED' && (event.round === undefined || event.round === round)) {
        start = index
        break
      }
    }
    return start < 0 ? ordered : ordered.slice(start)
  }, [events, round])
  const [step, setStep] = useState(0)

  if (!publicEvents.length) return <section className="replay-panel" aria-labelledby="replay-title">
    <h2 id="replay-title">Round replay</h2>
    <p>No public events are available to replay yet.</p>
  </section>

  const current = publicEvents[Math.min(step, publicEvents.length - 1)]
  const compatibleSnapshot = current.snapshotVersion === datasetVersion
  return <section className="replay-panel" aria-labelledby="replay-title">
    <div className="replay-heading"><div><h2 id="replay-title">Round replay</h2>
      <p>Round {round} · Dataset {datasetVersion}</p></div>
      <span>STEP {step + 1}/{publicEvents.length}</span></div>
    <div className="replay-controls">
      <button className="secondary-button" onClick={() => setStep(value => Math.max(0, value - 1))} disabled={step === 0}>Previous</button>
      <button className="secondary-button" onClick={() => setStep(value => Math.min(publicEvents.length - 1, value + 1))} disabled={step >= publicEvents.length - 1}>Next</button>
    </div>
    {compatibleSnapshot
      ? <StepMap stations={stations} event={current}/>
      : <p className="replay-map-unavailable">Geographic snapshot unavailable for this dataset version; no map is shown rather than substituting current station data.</p>}
    <p className="replay-summary" aria-live="polite" aria-atomic="true">{summary(current)}</p>
    {current.candidateCount !== undefined && <p className="replay-candidates"><span className="candidate-mark" aria-hidden="true"/> {current.candidateCount} candidates remain after this clue</p>}
    <small>Manual playback · No private hand or hiding location is shown.</small>
  </section>
}
