# Phase 6A integration audit and planning

Audit date: 3 December 2026. Scope: read-only main Zesk audit and planning in the fraud service workspace. No main application source, database, branch, remote, deployment, provider, payout or wallet was changed.

## Main repository examined

Local checkout: `/Users/prathyusha/Documents/Project vyral 501`.

Current local worktree: `zesk-v2-transformation`, HEAD `bd4b2f71af85790f95a2f1dc226d70288392466a`. Local refs include `origin/zesk-v2-transformation` at the same revision and `origin/main` at `9e23d7c7ddd3f56a49e35663e524b499056903ec`. The transformation branch is the source used for the file-level audit; it differs materially from default main. Branch selection for integration remains unresolved.

The local worktree contains two pre-existing modified tracked worker files (`apps/worker/package.json`, `apps/worker/src/index.ts`) and numerous untracked directories and files, including data, deliverables, references and tool configuration. These were preserved. No contents of unrelated untracked data were copied into the audit. Current pre/post audit HEAD, tracked diff digest and porcelain status digest matched: `bd4b2f71af85790f95a2f1dc226d70288392466a`, `8bd11f7c627fec3a2fc12176ba157167d10e8cfd26884e467c7d3374522c530f`, and `291d5512708504d13dc4c1c3b72c8e36e68423cdb6c379d02f85acf2ccb79f42` respectively.

A fresh `git ls-remote` attempt could not resolve `github.com` in this environment. Therefore the locally checked-out branch and cached remote-tracking refs are the latest source available here, but current upstream tip currency is not independently verified in this run. The earlier read-only audit recorded a matching transformation tip and remote default-main revision. Provide network access or a refreshed read-only checkout before treating these revisions as current upstream.

## Verified architecture and integration findings

The audited transformation branch is a pnpm/TypeScript monorepo: Express 5 API, Next.js/React web app, Prisma/PostgreSQL persistence, integrations package and worker. Existing user sessions, CSRF checks, role permissions, campaign membership and creator/submission relationships are present in source. They do not authenticate the fraud service by themselves.

Submission creation persists through a transaction and emits an outbox event. Drafts share the submission path. Content routes and the worker contain provider sync and manual metric workflows, but their presence does not prove creator-authorized analytics access or period-comparable evidence. Existing brand verification responses already expose risk signals and checks. A new status-only fraud advisory contract is required; do not reuse existing `RiskAssessment` or equate it with the separate service's advisory.

Reward settlement, wallet, ledger and payout routes remain owned by Zesk. The shared outbox has its own consumer behavior; the fraud integration needs a dedicated delivery record/worker to avoid competing consumers and failure coupling. Ordinary submission and financial workflows must continue through fraud-service outages.

Verified source locations and proposed integration points are recorded in `MAIN_ZESK_CURRENT_ARCHITECTURE.md` and `EXACT_INTEGRATION_POINTS_V2.md`. New producer, events, auth delegation, projections, UI placements and delivery storage remain proposals, not implemented or verified integration points.

## Service boundary and interfaces

The proposals specify trusted server-side tenant mapping; authenticated tenant-bound service identity; creator, campaign and submission IDs derived from authorized main-app joins; versioned events; immutable evidence revisions; idempotency and conflict detection; bounded timeouts/retries; independent availability; audit attribution; and status-only campaigner responses. The service cannot decide rewards, wallets, payouts or account restrictions.

Administrator access recommendation: separate fraud application behind an authenticated Zesk gateway, with explicit fraud permissions, tenant/case checks and short-lived delegated identity. This preserves service isolation while avoiding a second user directory. Production identity, revocation, transport and reviewer authorization remain unverified.

The synthetic test plan uses isolated databases and fixture providers, tests tenant/campaign isolation, corrections, revocation, replay, outage independence, financial-state invariance and recovery. Shadow mode is default-off, advisory-only, independently disableable and rollback-safe. These are plans only; no staging integration was started.

Campaigner exposure has material reputational risk: the sealed synthetic evaluation marked all eight genuine viral fixtures `Potential bot risk`. Keep campaigner display disabled until product, privacy and legal owners approve uncertainty language and rollout. No terminology or thresholds changed.

## Detection compatibility

The Phase 5D compatibility guard changes `phase5c3/advisory.py` SHA-256 from `d033ee74c14489e3edf025003b700a83e8aedfc32d021b348fe4e6fcd51fe9cd` to `e692fff45acc01d560a2b325a3eb757ebc7a90b64df50492c3f526e98f8fd871`. It returns no projection for legacy cases without a content/submission identifier. The supported-case policy and `phase3a/config.json` remain unchanged. The verified Phase 5C.4 archive comparison found only that compatibility guard line; sealed evaluation data was not reopened.

## Tests and verification

A fresh rerun passed 148 tests across the documented service regression suites and Phase 5C research suites, with zero failures: 116 standard Node/Python/PostgreSQL/HTTP/routing tests, plus 32 isolated research tests. The two `test_legacy_compat` checks passed within the Phase 5C.3 suite and in a separate focused invocation. Local PostgreSQL/HTTP tests required approved loopback access; the sandbox-only first attempt could not connect. After loopback access was granted, all listed suites passed.

The historical Phase 5D completion report records 147 tests passed; the earlier Phase 6A report recorded 149 after two compatibility checks. The fresh enumerated run totals 148 because suite membership differs from the earlier aggregate. Do not treat these differently assembled totals as a single comparable test count. Detailed fresh logs remain in `/private/tmp/zesk-6a-regression-escalated.log` and `/private/tmp/zesk-6a-research-clean.log`.

The prior separate authenticated PostgreSQL campaigner authorization verification remains documented in the Phase 5D report. This audit did not independently repeat that browser check.

## Security and readiness gates

Real-provider ingestion and production remain **NO-GO**. Open requirements include container CVE remediation/triage, production identity and tenant trust, provider rights and creator consent, retention/deletion and review ownership, independent security review, externally protected audit integrity, representative real-world validation, false-positive communication, operational recovery/monitoring and formal accessibility review. Existing image scan findings remain unresolved; see `CONTAINER_SCAN_REPORT.md`.

Separate fraud access and shadow mode may be designed further, but no Phase 6B work is authorized by this report. No threshold change, dashboard redesign, public deployment or financial action is approved.

## Backups

Verified pre-phase archive: `../backups/fraud-detection-20261203-162139-6a-before.zip`, SHA-256 `7e5746d58c3d7303062aec68c8f70232cf7bf35bf14dfa9fe190dc482b78b658`. It matches the verified Phase 5D final archive and passes `unzip -t`.

A timestamped final source archive was created after this report and memory updates. Its exact path, SHA-256, file count and ZIP integrity result are recorded in the sibling backup manifest and the checkpoint.

## Decision

Phase 6A local audit and planning are complete. Main repository modifications: none. Next action requires refreshed main-repository source access to confirm upstream tip, then separate explicit approval for Phase 6B. Real-provider and production gates remain closed.
