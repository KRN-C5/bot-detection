const id = /^[A-Za-z0-9_-]{1,96}$/
const fields = ['claimId', 'contentId', 'metric', 'definition', 'periodStart', 'periodEnd', 'views']
const utc = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return false
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString() === value.replace('Z', '.000Z')
}

export function validClaim(claim) {
  if (!claim || typeof claim !== 'object' || Array.isArray(claim)) return false
  if (Object.keys(claim).length !== fields.length || !fields.every(field => Object.hasOwn(claim, field))) return false
  if (![claim.claimId, claim.contentId, claim.definition].every(value => typeof value === 'string' && id.test(value))) return false
  return claim.metric === 'views' && Number.isSafeInteger(claim.views) && claim.views >= 0 && utc(claim.periodStart) && utc(claim.periodEnd) && claim.periodStart < claim.periodEnd
}

// Adapter contract: getMeasurement receives a trusted tenant and claim, and returns
// an unavailable result or a measurement with source, period, version and completeness.
export function reconcile(claim, evidence) {
  if (!evidence || evidence.status !== 'available') return { outcome: 'unavailable', reason: evidence?.reason ?? 'missing_evidence' }
  const m = evidence.measurement
  if (!m || m.source !== 'mock_youtube' || typeof m.revision !== 'string' || !id.test(m.revision) ||
      !utc(m.asOf) || !utc(m.periodStart) || !utc(m.periodEnd) || m.periodStart >= m.periodEnd ||
      !Number.isSafeInteger(m.views) || m.views < 0 || typeof m.complete !== 'boolean') {
    return { outcome: 'unavailable', reason: 'invalid_provider_evidence' }
  }
  if (m.contentId !== claim.contentId || m.metric !== claim.metric || m.definition !== claim.definition || m.periodStart !== claim.periodStart || m.periodEnd !== claim.periodEnd) {
    return { outcome: 'incomparable', reason: 'measurement_mismatch', evidence: m }
  }
  if (!m.complete || m.asOf < m.periodEnd) return { outcome: 'unavailable', reason: 'reporting_incomplete', evidence: m }
  return { outcome: m.views === claim.views ? 'match' : 'review', evidence: m }
}

export function createIntake(adapter) {
  const claims = new Map()
  return {
    async submit(tenant, claim) {
      if (!validClaim(claim)) return { status: 422, body: { error: 'INVALID_CLAIM' } }
      const key = JSON.stringify([tenant, claim.claimId])
      const canonical = JSON.stringify(fields.map(field => claim[field]))
      const existing = claims.get(key)
      if (existing && existing.canonical !== canonical) return { status: 409, body: { error: 'CLAIM_CONFLICT' } }
      if (existing) return existing.promise
      const promise = (async () => {
        let evidence
        try { evidence = await adapter.getMeasurement(tenant, claim) } catch { evidence = { status: 'unavailable', reason: 'provider_error' } }
        return { status: 200, body: { claimId: claim.claimId, provenance: 'client_claim', provider: 'synthetic_mock', persisted: false, ...reconcile(claim, evidence) } }
      })()
      claims.set(key, { canonical, promise })
      return promise
    },
  }
}
