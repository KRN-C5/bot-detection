import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { validateObservation } from './observation.mjs'
import { validationReceipt } from './data.mjs'

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

export function createApi() {
  return createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health/live') return send(res, 200, { status: 'ok' })
    if (req.method !== 'POST' || req.url !== '/api/v1/observations/validate') return send(res, 404, { error: 'NOT_FOUND' })
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(res, 415, { error: 'JSON_REQUIRED' })
    const chunks = []
    let bytes = 0
    try {
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > 8192) return send(res, 413, { error: 'BODY_TOO_LARGE' })
        chunks.push(chunk)
      }
      const observation = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!validateObservation(observation)) return send(res, 422, { error: 'INVALID_OBSERVATION' })
      send(res, 200, { success: true, data: validationReceipt(observation.observationId) })
    } catch {
      send(res, 400, { error: 'INVALID_JSON' })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FRAUD_PORT ?? 4300)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid FRAUD_PORT')
  createApi().listen(port, '127.0.0.1')
}
