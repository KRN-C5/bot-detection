import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApi } from '../src/api.mjs'

const server = createApi()
let base
before(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
})
after(() => new Promise(resolve => server.close(resolve)))
const sample = { observationId: 'o1', submissionId: 's1', campaignId: 'c1', idempotencyKey: 'k1',
  eventType: 'metricSnapshot', platform: 'instagram', ingestionSource: 'clientClaim', views: 0 }
function post(body, type = 'application/json') {
  return fetch(base + '/api/v1/observations/validate', { method: 'POST', headers: { 'content-type': type }, body })
}
test('health exposes only status', async () => {
  const response = await fetch(base + '/health/live')
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { status: 'ok' })
})
test('repeat validation gives the same unverified, unpersisted receipt', async () => {
  for (const extra of [{}, { observedAt: '2026-01-01T00:00:00Z' }]) {
    const response = await post(JSON.stringify({ ...sample, ...extra }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { success: true, data: { observationId: 'o1', verificationStatus: 'unverified', persisted: false } })
  }
})
test('rejects missing, forged, ill-typed and impossible values', async () => {
  for (const patch of [{ views: -1 }, { views: '10' }, { idempotencyKey: undefined }, { verified: true },
    { platform: 'unknown' }, { observedAt: '2026-02-30T00:00:00Z' }, { observedAt: '2026-01-01' }]) {
    assert.equal((await post(JSON.stringify({ ...sample, ...patch }))).status, 422)
  }
})
test('rejects malformed, oversized and non-JSON bodies', async () => {
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('a'.repeat(8193))).status, 413)
  assert.equal((await post('{}', 'text/plain')).status, 415)
})
test('runs without CLIPX adapters and exposes no payout decision operation', async () => {
  assert.equal((await post(JSON.stringify({ ...sample, payoutDecision: 'release' }))).status, 422)
  assert.equal((await fetch(base + '/api/v1/payouts/release', { method: 'POST' })).status, 404)
})
