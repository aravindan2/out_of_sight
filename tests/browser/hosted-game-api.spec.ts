import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const endpoint = process.env.HOSTED_GAME_API_URL
const publishableKey = process.env.HOSTED_SUPABASE_PUBLISHABLE_KEY

test.skip(
  !endpoint || !publishableKey,
  'Hosted acceptance skipped: configure HOSTED_GAME_API_URL and HOSTED_SUPABASE_PUBLISHABLE_KEY.',
)

test('hosted game-api accepts the documented request envelope', async ({ request }) => {
  const projectUrl = process.env.HOSTED_SUPABASE_URL || new URL(endpoint!).origin
  const auth = createClient(projectUrl, publishableKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await auth.auth.signInAnonymously()
  expect(error?.message, 'Hosted probe requires anonymous sign-in on the staging project').toBeUndefined()
  expect(data.session, 'Hosted probe requires an authenticated guest token').toBeTruthy()
  // The guest identity is temporary to the test process. The probe creates no game room.
  const response = await request.post(endpoint!, {
    headers: {
      apikey: publishableKey!,
      Authorization: `Bearer ${data.session!.access_token}`,
    },
    data: { path: '/api/health', method: 'GET', body: null },
    timeout: 15_000,
  })

  expect(response.ok(), `game-api returned HTTP ${response.status()}`).toBeTruthy()
  const result: unknown = await response.json()
  expect(result).toBeTruthy()
  expect(typeof result).toBe('object')
  const record = result as Record<string, unknown>
  const payload = typeof record.body === 'object' && record.body !== null
    ? record.body as Record<string, unknown>
    : record
  expect(payload.ok).toBe(true)
})
