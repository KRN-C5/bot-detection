import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIntake, reconcile } from './reconciliation.mjs'
import { createMockProvider } from './mock-provider.mjs'
import { createMockApi } from './server.mjs'
import { once } from 'node:events'

const claim = { claimId: 'claim1', contentId: 'synthetic_video', metric: 'views', definition: 'synthetic_views_v1', periodStart: '2026-01-01T00:00:00Z', periodEnd: '2026-01-02T00:00:00Z', views: 100 }
const provider = createMockProvider()
test('matches, detects discrepancy and rejects invalid claims', async () => {
  const intake = createIntake(provider)
  assert.equal((await intake.submit('synthetic_tenant_a', claim)).body.outcome, 'match')
  assert.equal((await intake.submit('synthetic_tenant_a', { ...claim, claimId: 'c2', views: 101 })).body.outcome, 'review')
  for (const bad of [{ views: -1 }, { periodEnd: '2026-02-30T00:00:00Z' }, { tenantId: 'synthetic_tenant_a' }, { views: 2.5 }]) assert.equal((await intake.submit('synthetic_tenant_a', { ...claim, ...bad })).status, 422)
})
test('scopes deduplication, protects in-flight requests and rejects conflicting reuse', async () => {
  let calls = 0
  const intake = createIntake({ async getMeasurement(tenant, input) { calls++; await new Promise(resolve => setTimeout(resolve, 10)); return provider.getMeasurement(tenant, input) } })
  const [a, b] = await Promise.all([intake.submit('synthetic_tenant_a', claim), intake.submit('synthetic_tenant_a', claim)])
  assert.deepEqual(a, b); assert.equal(calls, 1)
  assert.equal((await intake.submit('synthetic_tenant_a', { ...claim, views: 5 })).status, 409)
  assert.equal((await intake.submit('synthetic_tenant_b', claim)).body.outcome, 'unavailable')
})
test('reports mismatch, missing evidence and reporting delay', async () => {
  const evidence = await provider.getMeasurement('synthetic_tenant_a', claim)
  assert.equal(reconcile({ ...claim, periodStart: '2025-12-31T00:00:00Z' }, evidence).outcome, 'incomparable')
  assert.equal(reconcile({ ...claim, definition: 'another' }, evidence).outcome, 'incomparable')
  assert.equal(reconcile(claim, null).outcome, 'unavailable')
  assert.equal(reconcile(claim, { ...evidence, measurement: { ...evidence.measurement, complete: false } }).reason, 'reporting_incomplete')
  assert.equal(reconcile(claim, { ...evidence, measurement: { ...evidence.measurement, asOf: '2026-01-01T00:00:00Z' } }).reason, 'reporting_incomplete')
  assert.equal(reconcile(claim, { ...evidence, measurement: { ...evidence.measurement, views: -1 } }).reason, 'invalid_provider_evidence')
})
test('provider correction is captured in a new assessment while replay remains stable', async () => {
  let revision = 1
  const intake = createIntake({ async getMeasurement(tenant, input) { const evidence = await provider.getMeasurement(tenant, input); evidence.measurement.views = revision === 1 ? 100 : 90; evidence.measurement.revision = 'rev' + revision; return evidence } })
  const first = await intake.submit('synthetic_tenant_a', claim)
  revision = 2
  assert.deepEqual(await intake.submit('synthetic_tenant_a', claim), first)
  const corrected = await intake.submit('synthetic_tenant_a', { ...claim, claimId: 'correction_check' })
  assert.equal(corrected.body.outcome, 'review'); assert.equal(corrected.body.evidence.revision, 'rev2')
})
test('HTTP binds tenant to configured credential and rejects tenant spoofing', async () => {
  const server = createMockApi({ tokens: [{ token: 'token_a', tenant: 'synthetic_tenant_a' }, { token: 'token_b', tenant: 'synthetic_tenant_b' }] })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/api/v1/mock/claims'
    const post = (token, body) => fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    assert.equal((await post('wrong', claim)).status, 401)
    assert.equal((await post('token_b', { ...claim, tenantId: 'synthetic_tenant_a' })).status, 422)
    assert.equal((await (await post('token_b', claim)).json()).outcome, 'unavailable')
    assert.equal((await (await post('token_a', claim)).json()).outcome, 'match')
  } finally { await new Promise(resolve => server.close(resolve)) }
})
