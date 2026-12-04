# Isolated Zesk source snapshot

Source: `KRN-C5/project-vyral-501`, branch `zesk-v2-transformation`, commit `bd4b2f71af85790f95a2f1dc226d70288392466a`. Read-only `git ls-remote` confirmed this was the official branch tip on 3 December 2026.

The snapshot was extracted from that commit. It overlays only two pre-existing local worker edits from the original checkout: `apps/worker/package.json` and `apps/worker/src/index.ts`. Their combined tracked diff SHA-256 is `8bd11f7c627fec3a2fc12176ba157167d10e8cfd26884e467c7d3374522c530f`. No original checkout files were modified. Untracked files, configuration, credentials, private data, dependencies and `.git` were not copied.

Phase 6C adds isolated synthetic-only submission hooks, provider-adapter fixture mapping, receipt projection, advisory read authorization, and tests. Files changed in this source snapshot:

- `apps/api/src/fraud-integration.ts`
- `apps/api/src/routes/submissions.ts`
- `apps/api/src/routes/content.ts`
- `apps/worker/src/fraud-service-client.mjs`, `fraud-service-client.test.mjs`, `fraud-service-client.d.mts`
- `apps/worker/src/handlers.ts`, `outbox.ts`
- `packages/database/prisma/schema.prisma` and migration `20261203190000_synthetic_fraud_advisory`
- `tests/unit/fraud-integration.test.ts`, `fraud-worker.test.ts`, `submission-fraud-outbox.test.ts`

The fraud service v2 mapping change is in `fraud-detection/integration/shadow.py`; Phase 6B v1 event behavior remains covered by regression tests. This snapshot is not applied to the original Zesk repository and does not connect real accounts, provider credentials, or production data.
