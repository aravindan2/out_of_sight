import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  hostedAuthUser, linkHostedGoogleIdentity, onHostedAuthChange,
  signOutHostedAuth, switchHostedGoogleAccount,
} from './api'

type Props = {
  roomCount: number
  onSignOut: () => void
}

export default function HostedAuth({ roomCount, onSignOut }: Props) {
  const [user, setUser] = useState<User | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void hostedAuthUser().then(value => { if (active) setUser(value) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not read hosted sign-in status.') })
    const unsubscribe = onHostedAuthChange(value => setUser(value))
    return () => { active = false; unsubscribe() }
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Google sign-in failed.') }
    finally { setBusy(false) }
  }

  async function signOut() {
    const warning = user?.is_anonymous
      ? 'Signing out ends this anonymous identity. Its room memberships cannot be recovered unless you link an identity first.'
      : 'Your room memberships stay with this Google account and are not deleted.'
    if (!window.confirm(`Sign out of this hosted session? ${warning}`)) return
    await signOutHostedAuth()
    onSignOut()
  }

  function switchAccount() {
    const roomWarning = roomCount
      ? ` You currently have ${roomCount} room membership(s); they will remain with this guest identity and will not move to the Google account.`
      : ''
    if (!window.confirm(`Switch to a separate Google account? This signs out the guest identity; room memberships will not transfer.${roomWarning}`)) return
    void run(switchHostedGoogleAccount)
  }

  return <section className="hosted-auth" aria-labelledby="hosted-auth-heading">
    <div className="eyebrow">HOSTED IDENTITY</div>
    <h2 id="hosted-auth-heading">{user?.is_anonymous ? 'Continue as guest or link Google' : 'Google account'}</h2>
    <p>{user?.is_anonymous
      ? 'Linking Google preserves this anonymous Supabase identity and its room memberships when provider linking is enabled.'
      : 'Your Google identity is connected to this hosted session.'}</p>
    {user?.is_anonymous
      ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(linkHostedGoogleIdentity)}>
          {busy ? 'OPENING GOOGLE…' : 'LINK GOOGLE ACCOUNT'}
        </button>
      : <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(signOut)}>
          {busy ? 'SIGNING OUT…' : 'SIGN OUT'}
        </button>}
    {user?.is_anonymous && <button type="button" className="text-button" disabled={busy} onClick={switchAccount}>
      Switch to a separate Google account…
    </button>}
    {user?.is_anonymous && <button type="button" className="text-button" disabled={busy} onClick={() => void run(signOut)}>
      Sign out of guest session…
    </button>}
    {error && <p role="alert">{error}</p>}
    <small>Google sign-in requires the Google provider to be enabled in this Supabase project. No Google client secret is used in the browser.</small>
  </section>
}
