# Repository audit

The input is the ZIP snapshot rooted at `Project vyral 501/`. Its Git HEAD is main at 6d6cd848c5f14fc7c3ee83d04f2828cbefe43c6f. Git status on a temporary reconstruction showed modified web pages, components, manifests, lockfile and other tracked files, plus untracked UI assets, tools and documentation. Generated dependencies, secrets and hook scripts were omitted from reconstruction. The nearby live checkout has a different HEAD and reported clean on main tracking origin/main. The archive governs this audit.

The delivery repository began on unborn main with an empty working tree. Place the service under fraud-detection/ here. No shared workspace membership, credentials, migrations or app edits are required.

## Verified evidence

- README, architecture and package manifests describe a pnpm modular monolith. apps/web uses Next.js App Router and React. apps/api mounts Express routes at /api/v1. apps/worker handles asynchronous work.
- apps/api/src/http/context.ts verifies bearer or cookie access tokens, checks the stored session and loads permissions. Cookie mutations have CSRF protection.
- packages/database/prisma/schema.prisma targets PostgreSQL. The archive includes initial and demo-flag migrations. Submission, SubmissionMetricSnapshot, SubmissionReview, FraudCase, PayoutHold and ledger models already exist.
- docs/FRAUD_DETECTION.md documents duplicate platform/content protection, membership and rule-version checks, evidence-backed manual verification and approval gates. Reward and financial packages own calculation and posting. The architecture names a fraud-engine package as a design component. No corresponding package manifest exists in the snapshot.
- docs/API_DESIGN.md specifies camelCase, versioned paths and UTC timestamps. Existing tests cover money, CPM, ledger integrity, authentication, settlement and withdrawal idempotency. Database integration suites require seeded PostgreSQL.
- docs/DEPLOYMENT.md distinguishes embedded PostgreSQL and transactional outbox in the pilot from planned managed infrastructure. No service-specific Python manifest, Dockerfile or Compose file was identified in the relevant source tree.

## Assumptions, risks and recommendations

The standalone workspace is the intended delivery boundary. Assume no platform telemetry entitlements. Snapshot counts and manual observations can carry errors. Review integration ownership and evidence access before connecting either system. Preserve CLIPX as sole owner of financial decisions.
