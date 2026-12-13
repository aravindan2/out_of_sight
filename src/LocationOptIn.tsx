import { useState } from 'react'
import './LocationOptIn.css'
import { geolocationStatus } from './location-status.mjs'

type Props = {
  /** Called with accuracy only; raw coordinates are deliberately never exposed. */
  onLocationAvailable?: (result: { accuracyMeters: number }) => void
}

type LocationStatus = 'idle' | 'requesting' | 'success' | 'unsupported' | 'insecure' | 'denied' | 'unavailable' | 'timeout' | 'error'

/** Optional, explicit one-shot location permission. Never tracks or persists location. */
export default function LocationOptIn({ onLocationAvailable }: Props) {
  const [status, setStatus] = useState<LocationStatus>('idle')

  function requestLocation() {
    if (!window.isSecureContext) { setStatus('insecure'); return }
    if (!navigator.geolocation) { setStatus('unsupported'); return }
    setStatus('requesting')
    navigator.geolocation.getCurrentPosition(
      position => {
        // Do not retain or expose latitude/longitude; physical check-in needs a backend contract.
        onLocationAvailable?.({ accuracyMeters: Math.round(position.coords.accuracy) })
        setStatus('success')
      },
      error => setStatus(geolocationStatus(error)),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    )
  }

  const messages: Record<Exclude<LocationStatus, 'idle' | 'requesting'>, string> = {
    success: 'One location fix received. Coordinates were not sent or saved; this does not verify a check-in.',
    unsupported: 'Location is unavailable in this browser. Continue with virtual check-ins.',
    insecure: 'Browser location requires HTTPS (localhost is supported). Continue with virtual check-ins.',
    denied: 'Location permission was denied. You can continue with virtual check-ins.',
    unavailable: 'Your device could not determine a location. Continue with virtual check-ins.',
    timeout: 'Location request timed out. Continue with virtual check-ins.',
    error: 'Could not obtain location. Continue with virtual check-ins.',
  }

  return <section className="location-opt-in" aria-labelledby="location-opt-in-title">
    <div>
      <h3 id="location-opt-in-title">Optional physical location</h3>
      <p>Later, GPS may assist physical check-in. For now, this one-time test only checks browser access: no background tracking, and coordinates are not sent or saved. It does not verify gameplay. Virtual check-ins remain available.</p>
    </div>
    <button type="button" className="secondary-button" disabled={status === 'requesting'} onClick={requestLocation}>
      {status === 'requesting' ? 'REQUESTING LOCATION…' : 'ALLOW ONE-TIME LOCATION'}
    </button>
    {status === 'requesting' && <p role="status">Waiting for your device… You can deny the browser prompt or continue playing virtually.</p>}
    {status !== 'idle' && status !== 'requesting' && <p role="status" aria-live="polite">{messages[status]}</p>}
  </section>
}
