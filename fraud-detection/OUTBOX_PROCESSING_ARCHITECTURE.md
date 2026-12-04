# Outbox processing architecture — Phase 6C

- Submission record, original workflow outbox event, audit record, and optional synthetic fraud event are written with one Prisma transaction. Metrics snapshot, audit, and correction event are likewise atomic.
- New topic: `fraud.submission_requested`. Existing standard handlers and finance flows remain unchanged.
- The worker resolves submission and demo campaign from PostgreSQL and rechecks the fixed fixture allowlist. Caller-supplied tenant, content, or creator mappings are not trusted.
- Stable event ID is a hash of the outbox primary key. Correlation ID is a hash of the stored submission ID. Exact occurrence timestamp is captured in the transactional payload, so retry payloads are byte-stable.
- The worker claims rows with `FOR UPDATE SKIP LOCKED`, returns them ordered by creation time and ID, and blocks later fraud events for a submission while an earlier event remains undispatched.
- Fraud delivery retry delays are 1, 2, 4, 8, and 16 seconds; maximum attempts are six. The sixth failed attempt is marked dead and creates `OUTBOX_JOB_DEAD_LETTERED` audit data. Errors are bounded; the app submission request does not wait on the fraud service.
- Service receipt persistence is idempotent on `eventId`. If delivery succeeds but the projection write or outbox acknowledgment fails, replay returns a duplicate receipt and projection insert uses `ON CONFLICT DO NOTHING`.
- A disabled flag with a pending event is visible as a failed event and follows bounded retry/dead-letter handling. No silent successful acknowledgment occurs.

`nextAttemptAt` and append-only `fraud_advisory_projections` are introduced by migration `20261203190000_synthetic_fraud_advisory`. The migration has been schema-validated; it has not been deployed to a full Zesk application database in this phase.
