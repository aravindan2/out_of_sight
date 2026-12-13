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

function GoogleLogo() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.77 7.18l7.75 6.02c4.53-4.18 7.06-10.33 7.06-17.67Z"/>
    <path fill="#FBBC05" d="M10.54 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.92-5.78l-7.75-6.02c-2.15 1.45-4.92 2.3-8.17 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/>
  </svg>
}

export default function HostedAuth({ roomCount, onSignOut }: Props) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void hostedAuthUser().then(value => { if (active) setUser(value) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not read hosted sign-in status.') })
      .finally(() => { if (active) setLoading(false) })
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

  const googleConnected = Boolean(user && !user.is_anonymous && (
    user.app_metadata.provider === 'google' || user.identities?.some(identity => identity.provider === 'google')
  ))

  return <section className="hosted-auth" aria-labelledby="hosted-auth-heading">
    <div className="eyebrow">ACCOUNT</div>
    <h2 id="hosted-auth-heading">Sign-in status</h2>
    <p role="status">{loading ? 'Checking sign-in…' : googleConnected
      ? <>Signed in with Google{user?.email && <> as <strong>{user.email}</strong></>}.</>
      : user?.is_anonymous ? 'Playing as a guest. Link Google to keep access to your rooms.'
      : user ? 'Signed in.' : 'No active session.'}</p>
    {user?.is_anonymous
      ? <button type="button" className="secondary-button" disabled={busy || loading} onClick={() => void run(linkHostedGoogleIdentity)}>
          <GoogleLogo /> {busy ? 'Opening Google…' : 'Link Google account'}
        </button>
      : user && <button type="button" className="secondary-button" disabled={busy || loading} onClick={() => void run(signOut)}>
          {busy ? 'SIGNING OUT…' : 'SIGN OUT'}
        </button>}
    {user?.is_anonymous && <button type="button" className="secondary-button" disabled={busy || loading} onClick={switchAccount}>
      <GoogleLogo /> Continue with Google
    </button>}
    {user?.is_anonymous && <button type="button" className="text-button" disabled={busy} onClick={() => void run(signOut)}>
      Sign out of guest session…
    </button>}
    {error && <p role="alert">{error}</p>}
  </section>
}
