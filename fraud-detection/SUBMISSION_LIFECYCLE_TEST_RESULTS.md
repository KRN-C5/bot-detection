# Submission lifecycle test results — Phase 6C

## Focused application tests

- 4 tests: transactional event helper; demo and fixed-content allowlist; feature flags; correction fixture mapping.
- 1 test: actual shared `writeSubmission()` writer adds both normal and fraud outbox entries through the same Prisma transaction callback.
- 3 tests: worker gating, server-side submission mapping, stable event fields, correction event, failure visibility, and receipt projection.
- 7 Phase 6B/v2 tests: authenticated receipt, replay, strict schema, tenant binding, missing evidence, corrected `review` → `match`, and preserved observation history.
- 3 live PostgreSQL tests: readiness/replay, RLS tenant binding, and `review` → `match` correction with history retained.
- 9 Node adapter tests: allowlisted private URL, envelope validation, authorization headers, duplicate/retry, rejection, credential permissions, readiness, and bounded timeouts.

The current target run results are recorded in `PHASE_6C_COMPLETION_REPORT.md`; test counts distinguish prior suites from newly added tests.

## Limits

The main app's complete HTTP request through an actual Prisma transaction, running worker, and projection table was not executed. The migration was Prisma-schema validated but not applied to an app schema. The app route and worker types compile; API-helper and worker behavior use mocked transaction/transport objects. The fraud service's PostgreSQL E2E is live and separate. No real account, creator, provider, or payout data was used.
