import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createIntake } from './reconciliation.mjs'
import { createMockProvider } from './mock-provider.mjs'

export function createMockApi({ tokens, adapter = createMockProvider() }) {
  const intake = createIntake(adapter)
  const send = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  return createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health/live') return send(res, 200, { status: 'ok' })
    if (req.method !== 'POST' || req.url !== '/api/v1/mock/claims') return send(res, 404, { error: 'NOT_FOUND' })
    const header = req.headers.authorization ?? ''
    const supplied = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '')
    const identity = tokens.find(entry => {
      const expected = Buffer.from(entry.token)
      return supplied.length === expected.length && timingSafeEqual(supplied, expected)
    })
    if (!identity) return send(res, 401, { error: 'UNAUTHORIZED' })
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(res, 415, { error: 'JSON_REQUIRED' })
    const chunks = []; let size = 0
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > 8192) return send(res, 413, { error: 'BODY_TOO_LARGE' })
        chunks.push(chunk)
      }
      let claim
      try { claim = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(res, 400, { error: 'INVALID_JSON' }) }
      const result = await intake.submit(identity.tenant, claim)
      return send(res, result.status, result.body)
    } catch { if (!res.headersSent) send(res, 500, { error: 'INTERNAL_ERROR' }) }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const token = process.env.FRAUD_MOCK_TOKEN
  const port = Number(process.env.FRAUD_PORT ?? 4300)
  if (!token || token.length < 32) throw new Error('FRAUD_MOCK_TOKEN must contain at least 32 characters')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid FRAUD_PORT')
  createMockApi({ tokens: [{ token, tenant: 'synthetic_tenant_a' }] }).listen(port, '127.0.0.1')
}
