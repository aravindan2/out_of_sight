const HOST = 'https://staging.biltrewards.com'
const SESSIONS = 'https://staging.partnerapi.biltrewards.com/partner/checkout/v1/checkout-sessions'

export function checkoutStatus(data, attempt, merchant) {
  if (data.sessionId !== attempt.session || data.orderId !== attempt.order ||
      data.amounts?.subtotalCents !== attempt.subtotalCents || data.amounts?.currency !== attempt.currency ||
      (merchant && (data.configId ?? data.merchantCatalogId) !== merchant)) return 'unverified'
  if (data.status === 'COMPLETED' && data.paymentStatus === 'PAID' &&
      typeof data.checkoutPaymentId === 'string' && data.checkoutPaymentId.trim()) return 'confirmed'
  if (['CANCELED', 'CANCELLED'].includes(data.status)) return 'canceled'
  if (data.status === 'EXPIRED') return 'expired'
  if (['FAILED', 'REVERSED'].includes(data.status)) return 'failed'
  return 'pending'
}

export function checkoutLaunch(attempt) {
  if (!attempt?.launchCode || !/^[A-Za-z0-9_-]+$/.test(attempt.session) ||
      (attempt.launchExpires && Date.parse(attempt.launchExpires) <= Date.now())) return undefined
  return `${HOST}/checkout/${attempt.session}#launchCode=${encodeURIComponent(attempt.launchCode)}`
}

export async function biltCheckout({ client, secret, attempt, returnUrl, create }) {
  const tokenResponse = await fetch(`${HOST}/realms/enterprise-partner/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: client, client_secret: secret }),
    signal: AbortSignal.timeout(8000),
  })
  if (!tokenResponse.ok) throw new Error('Checkout authorization failed')
  const { access_token } = await tokenResponse.json()
  const headers = { Authorization: `Bearer ${access_token}` }
  const response = await fetch(create ? SESSIONS : `${SESSIONS}/${encodeURIComponent(attempt.session)}`, {
    method: create ? 'POST' : 'GET',
    headers: create ? { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': attempt.order } : headers,
    signal: AbortSignal.timeout(8000),
    body: create ? JSON.stringify({
      integratorCustomerId: 'out_of_sight_staging_guest',
      orderId: attempt.order,
      lineItems: [{
        integratorSkuId: 'out_of_sight_staging_mission',
        title: 'Out of Sight mission add-on (staging test)',
        lineItemType: 'PRODUCT', quantity: 1, unitPriceCents: 100, amountCents: 100, currency: 'USD',
      }],
      redirectOverrides: { paymentSuccess: returnUrl, sessionCancel: returnUrl, sessionExpired: returnUrl },
    }) : undefined,
  })
  if (!response.ok) throw new Error('Checkout request failed')
  const { data } = await response.json()
  if (!data || typeof data !== 'object') throw new Error('Invalid checkout response')
  return data
}
