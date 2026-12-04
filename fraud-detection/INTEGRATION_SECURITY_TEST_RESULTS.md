# Phase 6B integration security test results

## Synthetic PostgreSQL staging

- Tenant A and Tenant B use separate PostgreSQL logins bound by schema-v4 tenant identity and RLS.
- Tenant A could not read a Tenant B sentinel even after setting `zesk.tenant` to Tenant B. Tenant B read only its own sentinel.
- Tenant B service credential and expired service credential both received 403 for ingestion.
- Tenant fields are not accepted in the v2 event envelope. Receipts expose no tenant or case ID.
- Matching replay returned `duplicate`; changed request under the same event ID returned 409.
- Correlation ID was persisted into the integration-generated audit attribution; executor attribution was `synthetic_integration_engine`.
- Authenticated readiness returned 503 while the dedicated PostgreSQL container was stopped and 200 after recovery.
- Simulated acknowledgment loss resulted in a duplicate receipt on retry and the outbox persisted that receipt.

## Automated tests

- Phase 6A baseline: 148 passed, 0 failed, 0 skipped (116 standard and 32 isolated research tests; suite membership is recorded in the Phase 6A report).
- New Phase 6B automated suites: 19 passed, 0 failed, 0 skipped: 3 credential-rotation tests; 6 local HTTP integration tests; 8 Node adapter tests; 2 live PostgreSQL E2E tests.
- New distinct-event case-reuse regression verifies that a second event for the same submission extends the existing evidence chain without duplicating the case.
- Main Zesk original checkout verification: HEAD, branch, tracked diff digest and status digest matched pre-Phase 6B baseline.

Test logs are local under `/private/tmp/zesk-5b1-tests.RPywyx` and `/private/tmp/zesk-6b-research-venv.log`. Temporary secrets are excluded from these logs and the archive.

## Limits

These are synthetic local checks, not a penetration test or production identity review. No public endpoint, real provider, actual Zesk submission path, unauthorized creator data, payout route or wallet was exercised. Docker's internal-only network prevented a live host Node-to-container test; the Node adapter was tested with transport mocks, while live HTTP used the fixture outbox harness.
