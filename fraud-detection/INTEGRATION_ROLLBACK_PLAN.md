# Proposed rollback

Disable campaigner and admin exposure, then stop new event publishing and delivery independently. Preserve in-flight records and audit history under the approved retention policy; do not delete evidence or database volumes as part of rollback. Let the main application's submission, settlement, wallet and payout paths continue. Monitor queue growth, errors and the unchanged financial workflow. Restore a prior service image and compatible schema only after backup and rollback rehearsals on synthetic staging. Replay retained idempotent events after authorization and compatibility checks. Record owner, timing and incident decisions.

## Phase 6B synthetic rollback

No production producer, user-facing exposure or financial workflow is connected. To disable this local test path, set `ZESK_FRAUD_EMERGENCY_DISABLED=1` / `ZESK_FRAUD_INTEGRATION_ENABLED=0`, then stop only Compose project `zesk-phase6b`. Use `docker compose down` without `-v` to preserve the isolated synthetic volume. Keep the original Zesk checkout and all Phase 1–6A work untouched. The fixture dispatcher is the only producer; it can be stopped without affecting ordinary Zesk workflows. Re-enable only by explicitly setting the secure-local synthetic flags and revalidating the private tenant credentials and schema.

Never use `down -v` as part of rollback unless the owner separately approves deletion of the synthetic DB volume. Never replay a fixture into a real service. This rollback is not a production rollback procedure; production identity, delivery ownership, retention and operator authorization remain unresolved.

## Phase 6C isolated source rollback

Phase 6C changes exist only under `fraud-detection/phase6b/zesk-snapshot`. Stop the worker publisher first by disabling both synthetic flags and emergency-off if needed. Stop only Phase 6B containers with `docker compose down` (never `-v`); retain `zesk-phase6b-postgres`. Do not modify the original `Project vyral 501` checkout. Preserve pending/dead-letter outbox rows and advisory projections for review. The database migration is additive; a rollback of future deployment must be tested against a verified backup and must not delete historical projections. Full Zesk app HTTP/Prisma E2E and admin evidence read authorization remain gates before any later phase.
