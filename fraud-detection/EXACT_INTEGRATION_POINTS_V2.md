# Integration points on pinned source — provisional

- `apps/api/src/fraud-integration.ts`: gated, fixed-fixture outbox producer.
- `apps/api/src/routes/submissions.ts`: shared submission writer and event transaction; newer upstream account ownership resolution retained.
- `apps/api/src/routes/content.ts`: metric update and authorized advisory status route; newer upstream `syncPolicy()` retained.
- `apps/worker/src/handlers.ts`, `outbox.ts`, `fraud-service-client.mjs`: event validation, bounded dispatch and service client.
- `apps/worker/src/index.ts`: upstream analytics and earlier content sync/trending loops merged; runtime coexistence remains unverified.
- `packages/database/prisma/schema.prisma` and migration `20261203190000_synthetic_fraud_advisory`: additive advisory projection and retry metadata; schema validates, full application migration remains unverified.
- `integration/shadow.py` in the fraud service: fixture provider evidence and corrections.

Full route authorization and real application DB round-trip remain open. This is an isolated fixture integration, not production approval.
