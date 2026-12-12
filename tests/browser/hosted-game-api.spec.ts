import { expect, test } from '@playwright/test'

const endpoint = process.env.HOSTED_GAME_API_URL
const publishableKey = process.env.HOSTED_SUPABASE_PUBLISHABLE_KEY

test.skip(
  !endpoint || !publishableKey,
  'Hosted acceptance skipped: configure HOSTED_GAME_API_URL and HOSTED_SUPABASE_PUBLISHABLE_KEY.',
)

test('hosted game-api accepts the documented request envelope', async ({ request }) => {
  // Read-only health probe: never creates a room or modifies hosted game data.
  const response = await request.post(endpoint!, {
    headers: {
      apikey: publishableKey!,
      Authorization: `Bearer ${publishableKey!}`,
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
