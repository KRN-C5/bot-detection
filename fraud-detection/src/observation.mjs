const identifier = /^[A-Za-z0-9_-]{1,96}$/
const identifiers = ['observationId', 'campaignId', 'submissionId', 'idempotencyKey']
const fields = new Set([...identifiers, 'platform', 'eventType', 'ingestionSource', 'views', 'observedAt'])

export function validateObservation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  if (Object.keys(input).some(key => !fields.has(key))) return false
  if (!identifiers.every(key => typeof input[key] === 'string' && identifier.test(input[key]))) return false
  if (!['instagram', 'youtube'].includes(input.platform) || input.eventType !== 'metricSnapshot') return false
  if (input.ingestionSource !== 'clientClaim' || !Number.isSafeInteger(input.views) || input.views < 0) return false
  if (input.observedAt === undefined) return true
  const time = input.observedAt
  if (typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time)) return false
  const millis = Date.parse(time)
  return Number.isFinite(millis) && new Date(millis).toISOString() === time.replace('Z', '.000Z')
}
