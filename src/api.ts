import { createClient, type User } from '@supabase/supabase-js'

const apiRoot = '/api'
const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const hostedMode = Boolean(url && publishableKey)
const localMode = import.meta.env.DEV && !url && !publishableKey

const supabase = hostedMode ? createClient(url!, publishableKey!, {
  auth: { flowType: 'pkce' },
}) : null
let authPromise: Promise<void> | null = null

export async function ensureHostedAuth() {
  if (!supabase) return
  if (!authPromise) authPromise = (async () => {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (!data.session) {
      const result = await supabase.auth.signInAnonymously()
      if (result.error) throw result.error
    }
  })().catch(error => {
    authPromise = null
    throw error
  })
  await authPromise
}

export async function hostedAuthUser(): Promise<User | null> {
  if (!supabase) return null
  await ensureHostedAuth()
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  return data.user
}

export function onHostedAuthChange(callback: (user: User | null) => void) {
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null))
  return () => data.subscription.unsubscribe()
}

function authRedirectUrl() {
  // Do not accept a caller-supplied redirect. Keep only supported invite parameters
  // from this same-origin page so OAuth cannot become an open redirect.
  const redirect = new URL(`${location.pathname}`, location.origin)
  const params = new URLSearchParams(location.search)
  const room = params.get('room')
  const spectator = params.get('spectator')
  if (room && /^[A-Z0-9]{6}$/i.test(room)) redirect.searchParams.set('room', room.toUpperCase())
  else if (spectator && /^[A-Za-z0-9_-]{8,256}$/.test(spectator)) redirect.searchParams.set('spectator', spectator)
  return redirect.toString()
}

export async function linkHostedGoogleIdentity() {
  if (!hostedMode || !supabase) throw new Error('Google sign-in is only available in hosted mode.')
  await ensureHostedAuth()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error) throw error
  if (!user?.is_anonymous) throw new Error('This session is already linked to an account.')
  const { data, error: linkError } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: authRedirectUrl(), skipBrowserRedirect: true },
  })
  if (linkError) throw linkError
  if (!data.url) throw new Error('Supabase did not return a Google authorization URL.')
  location.assign(data.url)
}

export async function switchHostedGoogleAccount() {
  if (!hostedMode || !supabase) throw new Error('Google sign-in is only available in hosted mode.')
  // This is intentionally a separate, explicit action from linking. It does not
  // transfer anonymous room memberships to the Google account.
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  authPromise = null
  const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: authRedirectUrl(), skipBrowserRedirect: true },
  })
  if (oauthError) throw oauthError
  if (!data.url) throw new Error('Supabase did not return a Google authorization URL.')
  localStorage.removeItem('sessionToken')
  localStorage.removeItem('playerId')
  localStorage.removeItem('roomCode')
  location.assign(data.url)
}

export async function signOutHostedAuth() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  authPromise = null
}

export async function apiRequest<T>(path: string, method = 'GET', body?: unknown, localHeaders: Record<string, string> = {}): Promise<T> {
  if (localMode) {
    const response = await fetch(`${apiRoot}${path}`, {
      method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...localHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    return responseJson<T>(response)
  }
  if (!hostedMode) throw new Error('Hosted game services are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  await ensureHostedAuth()
  const { data: { session }, error } = await supabase!.auth.getSession()
  if (error || !session) throw new Error(error?.message || 'Hosted guest session is unavailable.')
  const { data, error: invokeError } = await supabase!.functions.invoke('game-api', {
    body: { path: `${apiRoot}${path}`, method, body: body ?? null },
    headers: { Authorization: `Bearer ${session.access_token}` },
    timeout: /\/bilt-(checkout|status)$/.test(path) ? 25_000 : 12_000,
  })
  if (invokeError) {
    if (invokeError.context instanceof Response) {
      return responseJson<T>(invokeError.context)
    }
    throw new Error(invokeError.message || 'Hosted game API request failed.')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Hosted game API returned an invalid response.')
  // Functions may return either the API object directly or a Response-like {status, body} envelope.
  const envelope = data as Record<string, unknown>
  if (typeof envelope.status === 'number' && envelope.body && typeof envelope.body === 'object') {
    return responseJson<T>(new Response(JSON.stringify(envelope.body), { status: envelope.status }))
  }
  return data as T
}

export function subscribeRoom(roomId: string, onChange: () => void) {
  if (!supabase) return () => {}
  const channel = supabase.channel(`room-events-${roomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events', filter: `room_id=eq.${roomId}` }, onChange)
    .subscribe()
  return () => { void supabase!.removeChannel(channel) }
}

async function responseJson<T>(response: Response): Promise<T> {
  const text = await response.text()
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch {
    throw new Error(`API returned a non-JSON response (HTTP ${response.status}).`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`API returned an invalid JSON response (HTTP ${response.status})`)
  const data = parsed as Record<string, unknown>
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `API request failed (HTTP ${response.status})`)
  return data as T
}
