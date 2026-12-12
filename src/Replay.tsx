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
}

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

export default function Replay({ events, round, datasetVersion }: {
  events: ReplayEvent[]
  round: number
  datasetVersion: string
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
  return <section className="replay-panel" aria-labelledby="replay-title">
    <div className="replay-heading"><div><h2 id="replay-title">Round replay</h2>
      <p>Round {round} · Dataset {datasetVersion}</p></div>
      <span>STEP {step + 1}/{publicEvents.length}</span></div>
    <div className="replay-controls">
      <button className="secondary-button" onClick={() => setStep(value => Math.max(0, value - 1))} disabled={step === 0}>Previous</button>
      <button className="secondary-button" onClick={() => setStep(value => Math.min(publicEvents.length - 1, value + 1))} disabled={step >= publicEvents.length - 1}>Next</button>
    </div>
    <p className="replay-summary" aria-live="polite" aria-atomic="true">{summary(current)}</p>
    {current.candidateCount !== undefined && <p className="replay-candidates"><span className="candidate-mark" aria-hidden="true"/> {current.candidateCount} candidates remain after this clue</p>}
    <small>Manual playback · No private hand or hiding location is shown.</small>
  </section>
}
