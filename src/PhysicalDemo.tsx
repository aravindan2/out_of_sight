import type { MapStation } from './GameMap'
import { useState } from 'react'

export type PhysicalDemoState = {
  phase: string
  players: { id: string; name: string; ready: boolean }[]
  meId: string
  isHost: boolean
  role: 'hider' | 'seeker'
  startStation: string
  stations: (MapStation & { connections: string[] })[]
  ownStation: string
  locked: boolean
  deadline: number | null
  movement?: { from: string; to: string; arrivalAt: number } | null
  guesses: number
  cluesRemaining: number
  clueCooldownUntil: number
  candidateCount: number
  clues: { seq: number; answer: string; km: number; previousCandidateCount: number; candidateCount: number }[]
  meetup?: { stationName: string; notice: string }
  captureCode?: string
  captureRequest?: boolean
  result?: string
}

type Props = {
  state: PhysicalDemoState
  now: number
  pending?: boolean
  onReady: () => void
  onStart: () => void
  onLock: () => void
  onTravel: (station: string) => void
  onGuess: (station: string) => void
  onClue: (km: number) => void
  onCapture: (action: 'request' | 'confirm' | 'dispute', code?: string) => void
}

/** Physical-mode controls are deliberately separate from Virtual and Bilt UI. */
export default function PhysicalDemo({ state, now, pending = false, onReady, onStart, onLock, onTravel, onGuess, onClue, onCapture }: Props) {
  const [captureCode, setCaptureCode] = useState('')
  const [radarKm, setRadarKm] = useState('0.5')
  const station = (id: string) => state.stations.find(item => item.id === id)
  const travelSeconds = state.movement ? Math.max(0, Math.ceil((state.movement.arrivalAt - now) / 1000)) : 0
  const arrivedStation = state.movement && !travelSeconds ? state.movement.to : state.ownStation
  const arrived = station(arrivedStation)
  const adjacent = state.stations.filter(item => item.id !== arrivedStation && arrived?.connections.includes(item.id))
  const lockSeconds = state.deadline ? Math.max(0, Math.ceil((state.deadline - now) / 1000)) : null
  const cooldownSeconds = Math.max(0, Math.ceil((state.clueCooldownUntil - now) / 1000))
  const allReady = state.players.length === 2 && state.players.every(player => player.ready)
  return <section className="physical-demo" aria-label="Physical demo simulation">
    <div className="physical-demo-label">SIMULATION · NO GPS OR LOCATION VERIFICATION</div>
    <p>All station visits and movement in this demo are simulated. Use only as a tabletop demo, not for navigation.</p>
    {state.phase === 'lobby' && <>
      <h2>Get ready at {station(state.startStation)?.name || 'the starting station'}</h2>
      <div className="physical-ready-list">{state.players.map(player =>
        <span key={player.id}>{player.name}: {player.ready ? 'Ready' : 'Not ready'}</span>)}</div>
      <button className="secondary-button" disabled={pending || state.players.find(player => player.id === state.meId)?.ready} onClick={onReady}>I’M READY</button>
      {state.isHost && <button className="primary-button" disabled={pending || !allReady} onClick={onStart}>START TOGETHER</button>}
    </>}
    {state.phase === 'hiding' && <>
      <h2 id="physical-lock-heading">{state.locked ? 'Hiding station locked' : 'Lock your hiding station'}</h2>
      {lockSeconds !== null && <p role="timer">Maximum lock time · {lockSeconds}s</p>}
      <p>Your simulated station: <strong>{arrived?.name || arrivedStation}</strong></p>
      <p aria-live="polite">{travelSeconds ? `Simulated travel · arrival in ${travelSeconds}s` : state.movement ? 'You arrived at this simulated station.' : 'Waiting at the simulated starting station.'}</p>
      {state.role === 'hider' && <label>Move to neighboring station
        <select disabled={pending || !!travelSeconds} value="" onChange={event => onTravel(event.target.value)}>
          <option value="" disabled>Choose a neighboring station</option>
          {adjacent.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {state.role === 'hider' && <button className="primary-button" disabled={pending || !!travelSeconds || state.locked || arrivedStation === state.startStation} onClick={onLock}>
        {state.locked ? 'STATION LOCKED' : 'LOCK THIS STATION'}
      </button>}
    </>}
    {state.phase === 'seeking' && <>
      <h2 id="physical-seeking-heading">{arrived?.name || 'Your simulated position'}</h2>
      <p aria-live="polite">{travelSeconds ? `Simulated travel · arrival in ${travelSeconds}s` : state.movement ? 'You arrived at this simulated station. Your map dot is visible only to you.' : 'Your map dot shows only your own simulated station.'}</p>
      <label>Travel to neighboring station
        <select disabled={pending || !!travelSeconds} value="" onChange={event => onTravel(event.target.value)}>
          <option value="" disabled>Choose a neighboring station</option>
          {adjacent.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
      </label>
      {state.role === 'seeker' && <div className="physical-radar" aria-labelledby="physical-radar-heading">
        <h3 id="physical-radar-heading">Radar clue · {state.cluesRemaining} remaining</h3>
        <p>Arrive at a board station before asking. Each clue preserves the hidden station and narrows the candidate list.</p>
        <label htmlFor="physical-radar-range">Range</label>
        <select id="physical-radar-range" value={radarKm} onChange={event => setRadarKm(event.target.value)}>
          <option value="0.5">500 m</option><option value="1">1 km</option><option value="2">2 km</option><option value="5">5 km</option>
        </select>
        <button className="secondary-button" disabled={pending || !!travelSeconds || state.cluesRemaining <= 0 || cooldownSeconds > 0}
          onClick={() => onClue(Number(radarKm))}>ASK RADAR</button>
        <span role="status">{travelSeconds ? `Arrive in ${travelSeconds}s before asking.` : cooldownSeconds ? `Clue cooldown · ${cooldownSeconds}s.` : state.cluesRemaining <= 0 ? 'Clue budget used.' : `${state.candidateCount} candidates remain.`}</span>
        {state.clues.map(clue => <p className="physical-clue-result" key={clue.seq}>
          <strong>{clue.answer}</strong><span>{clue.previousCandidateCount} → {clue.candidateCount} candidates</span>
        </p>)}
      </div>}
      <p>{state.guesses} guesses remaining</p>
      {state.role === 'seeker' && <button className="primary-button" disabled={pending || !!travelSeconds || arrivedStation === state.startStation || state.guesses <= 0} onClick={() => onGuess(arrivedStation)}>GUESS {arrived?.name || 'CURRENT STATION'}</button>}
    </>}
    {state.phase === 'endgame' && (state.role === 'hider'
      ? <><h2 id="physical-capture-heading">Capture confirmation</h2>{state.meetup&&<p>{state.meetup.stationName} · {state.meetup.notice}</p>}<p>Give the seeker the code in person, then confirm only if the capture happened.</p><strong>{state.captureCode || '—'}</strong>
        {state.captureRequest && <><button className="primary-button" disabled={pending} onClick={() => onCapture('confirm')}>CONFIRM CAPTURE</button>
          <button className="secondary-button" disabled={pending} onClick={() => onCapture('dispute')}>DISPUTE · VOID ROUND</button></>}</>
      : <><h2 id="physical-capture-heading">Capture confirmation</h2>{state.meetup&&<p>{state.meetup.stationName} · {state.meetup.notice}</p>}{state.captureRequest
        ? <p role="status">Request sent. Waiting for the hider to confirm.</p>
        : <><label>Capture code<input aria-label="Capture code" inputMode="numeric" maxLength={6} value={captureCode} onChange={event => setCaptureCode(event.target.value.replace(/\D/g, ''))}/></label>
          <button className="primary-button" disabled={pending || captureCode.length !== 6} onClick={() => onCapture('request', captureCode)}>REQUEST CAPTURE CONFIRMATION</button></>}</>)}
    {(state.phase === 'complete' || state.phase === 'void') && <>
      <h2>Round results</h2><p>{state.result || 'Round finished.'}</p>
    </>}
  </section>
}
