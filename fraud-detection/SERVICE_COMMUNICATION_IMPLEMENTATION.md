# Phase 6B service communication

## Scope

Phase 6B adds an isolated, synthetic-only communication path. The original Zesk checkout and ordinary submission, reward, wallet and payout workflows are unchanged. The worker source snapshot contains a Node.js adapter, but it is not wired into the real submission workflow; full event production remains Phase 6C.

## Contract

`POST /integration/v2/events` accepts only schema version 2 with the exact fields `schema_version`, `event_id`, `event_type`, `fixture_id`, `occurred_at`, and `correlation_id`. Events use an allowlisted fixture ID; caller-supplied tenant, campaign, creator or content ownership fields are rejected. `occurred_at` must be UTC RFC 3339. `Idempotency-Key` and `X-Correlation-ID` must equal their body values. Maximum v2 request body is 4096 bytes.

Accepted and duplicate events return a minimal v2 receipt containing event and correlation IDs, opaque synthetic receipt ID, advisory status, status, and `synthetic: true`. It omits tenant and case identifiers. Repeating the same event returns `duplicate`; reusing its event ID with different content returns `409 CONFLICT`.

`GET /integration/v2/health` and `/ready` require the same service identity. Readiness verifies the tenant-bound PostgreSQL connection and receipt schema. Error responses are intentionally generic: 400 invalid request, 403 forbidden identity, 404 disabled, 409 idempotency conflict, 429 rate limit, and 503 unavailable.

## Delivery behavior

`phase6b/zesk-snapshot/apps/worker/src/fraud-service-client.mjs` validates event and receipt schemas, reads an owner-only synthetic token file, enforces loopback HTTP and explicit feature flags, applies a 2-second default timeout (100–5000 ms allowed), and bounds retries to three with short backoff. It fails closed for invalid configuration and returns sanitized errors. The caller remains decoupled: the synthetic outbox records delivery state separately, and no ordinary workflow awaits fraud assessment.

The authenticated PostgreSQL E2E exercised the HTTP contract via the isolated fixture outbox runner. The Node adapter’s eight tests cover flags, schema, receipt validation, retries, timeout and credentials. A Node-to-container live E2E was not run: Docker's internal-only network correctly prevents publishing the service to the host, and no bridge with external egress was added to force that path.

## Compatibility

Existing v1 shadow endpoints are preserved. The only processing compatibility fix is stable case reuse for a later distinct synthetic event for an already-investigated submission, with the new observation extending the current observation chain. No detection threshold or referral policy changed.
