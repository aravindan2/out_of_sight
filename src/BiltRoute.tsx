import { useEffect, useRef, useState } from 'react'
import { apiRequest } from './api'

export type BiltRouteState = {
  locked: boolean
  startChecked: boolean
  choiceDeadline?: number
  options?: { answer: string; remaining: string[] }[]
  venue?: { name: string; location: string; lookedUpAt: number }
  mission: 'available' | 'started' | 'arrived' | 'unlocked'
  checkout?: string
  meetup?: string
  candidateCount?: number
  previousCandidateCount?: number
  coldTrailReady?: boolean
  coldTrailUntil?: number
}

type Props = {
  route: BiltRouteState
  code: string
  phase: string
  isHider: boolean
  pending: boolean
  now: number
  returnFromCheckout: boolean
  clue?: string
  stationName: (id: string) => string
  previewChoice: (ids: string[]) => void
  command: (type: string, payload?: Record<string, unknown>) => Promise<void>
  sync: () => Promise<void>
}

export default function BiltRoute({ route, code, phase, isHider, pending, now, returnFromCheckout, clue, stationName, previewChoice, command, sync }: Props) {
  const [pair, setPair] = useState('')
  const [showMission, setShowMission] = useState(route.mission === 'arrived' || returnFromCheckout)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const handledReturn = useRef(false)
  const checkout = async (launch: boolean) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setStatus(launch ? 'Opening Bilt Checkout…' : 'Checking checkout…')
    try {
      const result = await apiRequest<{ status: string; url?: string }>(`/rooms/${code}/bilt-${launch ? 'checkout' : 'status'}`, 'POST', {})
      if (result.url) {
        location.assign(result.url)
        return
      }
      setStatus({
        pending: 'Payment is pending. You can keep seeking and check again.',
        reserved: 'Checkout setup was interrupted. Continue to retry.',
        unlocked: 'Clue 2 unlocked.',
        confirmed: 'Payment verified. The search has already ended.',
        canceled: 'Checkout canceled. You can retry or keep seeking.',
        expired: 'Checkout expired. You can retry or keep seeking.',
        failed: 'Checkout failed. You can retry or keep seeking.',
      }[result.status] || 'No checkout is waiting for confirmation.')
      await sync()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Checkout is unavailable.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (returnFromCheckout && !isHider && !handledReturn.current) {
      handledReturn.current = true
      void checkout(false)
    }
  }, [returnFromCheckout, isHider, code])

  async function createPair() {
    const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    const token = hex(crypto.getRandomValues(new Uint8Array(24)))
    const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
    await command('bilt-pair', { hash })
    setPair(`${code}.${token}`)
  }

  if (phase === 'clue_choice') return <section className="phase-action">
    <h2>{isHider ? 'Choose the first clue' : 'Waiting for the first clue'}</h2>
    <p>{Math.max(0, Math.ceil(((route.choiceDeadline ?? now) - now) / 1000))} seconds until the first option is shared automatically.</p>
    {route.options?.map((option, index) => <div key={option.answer}>
      <button className="secondary-button" disabled={pending} onClick={() => void command('bilt-clue', { choice: index === 0 ? 'first' : 'second' })}>{option.answer}</button>
      <a href="#round-map" onClick={() => previewChoice(option.remaining)}>Preview on map</a>
      <p>{option.remaining.length} stations remain · {option.remaining.map(stationName).join(' · ')}</p>
    </div>)}
  </section>

  if (phase === 'endgame' && route.meetup) return <section className="phase-action"><h2>Meet at the station</h2><p>Meet at street level near {route.meetup}.</p>{status && <p role="status">{status}</p>}</section>
  if (phase !== 'seeking') return status ? <p role="status">{status}</p> : null

  return <section className="phase-action bilt-clue-panel" aria-labelledby="bilt-route-heading">
    <h2 id="bilt-route-heading">{route.mission === 'unlocked' ? 'Clue 2 unlocked' : 'The Bilt subway hunt'}</h2>
    {clue && <section className="latest-clue" aria-label="Latest clue" aria-live="polite" aria-atomic="true">
      <h3>{clue}</h3>
      {route.candidateCount !== undefined && route.previousCandidateCount !== undefined &&
        <p>Possible stations: <strong>{route.previousCandidateCount} → {route.candidateCount}</strong>. The map now highlights the stations that fit.</p>}
    </section>}
    {(route.coldTrailUntil ?? 0) > now && <p>Cold Trail · guesses resume in {Math.ceil((route.coldTrailUntil! - now) / 1000)}s. Check-ins and the mission still work.</p>}
    {isHider && route.coldTrailReady && <section className="latest-clue" aria-label="Your card">
      <h3>Cold Trail</h3>
      <p>You earned this card by releasing the first clue. Play it once to pause guesses for up to 10 seconds.</p>
      <button className="secondary-button" disabled={pending} onClick={() => void command('play-card', { card: 'Cold Trail' })}>Play Cold Trail</button>
    </section>}
    <p>Use your phone while stopped. Check-ins are self-reported.</p>
    {isHider ? <p>{route.mission === 'unlocked' ? 'The seeker has a second clue.' : route.mission !== 'available' ? 'The seeker started the Bilt mission.' : 'The seeker is following the first clue.'}</p> :
      route.mission !== 'unlocked' && <>
        {!showMission && <button className="secondary-button" disabled={pending} onClick={() => { setShowMission(true); void command('bilt-open') }}>See Bilt mission</button>}
        {showMission && <>
          <h3>Optional neighborhood detour</h3>
          {route.venue ? <>
            <p>Venue supplied by the demo operator: <strong>{route.venue.name}</strong> near {route.venue.location}.</p>
            <p>Walk to the public sidewalk at the Union Square Park entrance on E 14th St and Union Square East. Confirm arrival to continue.</p>
            <p>The $1.00 staging checkout buys the game add-on. Use Bilt’s staging test card.</p>
            {route.mission !== 'arrived'
              ? <button className="secondary-button" disabled={pending} onClick={() => void command('bilt-arrive')}>Confirm arrival at the waypoint</button>
              : <>
                <button className="primary-button" disabled={busy || pending} onClick={() => void checkout(true)}>{['canceled', 'expired', 'failed'].includes(route.checkout ?? '') ? 'Retry Bilt Checkout' : 'Continue to Bilt Checkout'}</button>
                {route.checkout === 'pending' && <button className="secondary-button" disabled={busy || pending} onClick={() => void checkout(false)}>Check checkout status</button>}
              </>}
          </> : <>
            <p>Pair with the demo operator to load a venue.</p>
            <button className="secondary-button" disabled={pending} onClick={() => void createPair()}>Generate pairing code</button>
            {pair && <input readOnly aria-label="Bilt pairing code" value={pair} onFocus={event => event.currentTarget.select()}/>}
          </>}
          <button className="secondary-button" onClick={() => setShowMission(false)}>Keep seeking</button>
        </>}
      </>}
    {status && <p role="status">{status}</p>}
  </section>
}
