import test from 'node:test'
import assert from 'node:assert/strict'
import { geolocationStatus } from '../src/location-status.mjs'

test('maps browser geolocation errors to actionable status categories', () => {
  assert.equal(geolocationStatus({ code: 1 }), 'denied')
  assert.equal(geolocationStatus({ code: 2 }), 'unavailable')
  assert.equal(geolocationStatus({ code: 3 }), 'timeout')
  assert.equal(geolocationStatus({ code: 0 }), 'error')
})
