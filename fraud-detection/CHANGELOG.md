# Changelog

## Phase 6A integration audit

Read-only audit completed for the current transformation branch and remote default-branch revision. Branch selection and production/security gates remain open. 149 tests passed. [Report](PHASE_6A_COMPLETION_REPORT.md)

## Phase 5D fixture dashboard

Responsive dashboard and investigation views verified with 147 tests and authenticated synthetic staging. Real-provider and production gates remain blocked. [Report](PHASE_5D_COMPLETION_REPORT.md)

## Phase 5C.4 synthetic evaluation

The sealed fixture was evaluated under the pre-access freeze. 146 tests passed. Operational ML remains disabled; real-provider and production gates remain blocked. Await Phase 5D approval. [Report](PHASE_5C_4_COMPLETION_REPORT.md)

## Phase 5C.3 and 5C.3A targeted completion

Fixture-only advisory workflow and research completed within documented limits. The conservative operational policy remains. 145 tests passed; a separate PostgreSQL authorization check passed. Real-provider and production gates remain blocked. [Implementation report](PHASE_5C_3_COMPLETION_REPORT.md) · [Research report](PHASE_5C_3A_COMPLETION_REPORT.md)

## Phase 5C.2 targeted completion

Fixture-only research complete with 135 passing tests. Retain the conservative operational policy. Provider and production gates remain blocked. Phase 5C.3 requires approval. [Report](PHASE_5C_2_COMPLETION_REPORT.md)

## Phase 5C.2 research update

Correlation-aware synthetic analysis and a sealed future fixture set are saved. Further research remains, as recorded in [the status report](PHASE_5C_2_COMPLETION_REPORT.md). Real-provider ingestion and production remain blocked.

## 3 December 2026 — Phase 5C.1

Fixture-only historical research and evaluation complete. 123 tests passed. Real-provider ingestion and production remain NO-GO. Phase 5C.2 requires explicit approval. [Completion report](PHASE_5C_1_COMPLETION_REPORT.md)

## 3 December 2026 — Phase 5B.2

Added historical fixtures, normalization, transactional consent events, scoped retention dry runs, audit display and six tests. [Completion report](PHASE_5B_2_COMPLETION_REPORT.md)

## 3 December 2026 — Phase 5B.1

Added three synthetic adapters, versioned evidence, grant simulations, provider research, dashboard case provenance and nine focused tests. [Completion report](PHASE_5B_1_COMPLETION_REPORT.md)

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).


## Phase 5A.6

Added RLS migration, scoped PostgreSQL transactions, revision-chain ordering, duplicate JSON validation and audit-prefix checks.


## PostgreSQL backend completion

Connected dashboard, integration and retention to PostgreSQL, added version-2 migration, restricted-role staging, replay and backend tests.


## Phase 5A.5 finalization

Added partial PostgreSQL store, live database tests, safe backend selection and synthetic staging runtime verification.


## Phase 5A.5

Added local service limit, correction review, synthetic dispute holds, PostgreSQL migration draft and unverified staging Compose overrides.


## Phase 5A.4 finalization

Added layered quotas, fixture processing metrics, retention record classifications and overlapping protection reporting.


## Phase 5A.4

Added local limiter, tenant counters, structured request logs, health checks and synthetic retention holds and dry runs.


## Phase 5A.3 finalization

Added authenticated initiating actor and internal engine audit attribution with replay and correction coverage.


## Phase 5A.3

Added secure-local opaque credential adapter, permissions, tenant gates and local security tests.


## Phase 5A continuation

Added synthetic-only startup guard, SQLite history guards, limited HTTP protections, backup utility and unverified container configuration.


## 2026-12-01

- Phase 1 created an isolated Node validation service, documentation and five tests. The permitted test run passed all five.
- Phase 1.5 added threat, data, technology and architecture research. Tests were not rerun.
- Added local project memory, handoff and timestamped checkpoint. No application code was changed or tested during this documentation task.
- Phase 2A added mock tenant-scoped claim reconciliation and five tests. The combined suite passed 10/10 with loopback access. See PHASE_2A_COMPLETION_REPORT.md.
- Phase 2B added isolated web-session research, pinned environment, validation, reproducible baselines and evaluation. Two Python tests and ten Node tests passed. An initial missing-value failure was corrected and documented.
- Phase 2C added isolated aggregate feature extraction, synthetic MAD prototype, validation-only threshold review and documentation. Five anomaly, two research and ten Node tests passed.
- Phase 3A added isolated versioned rules, evidence contract, synthetic graph feasibility and expanded evaluation. Five new, five anomaly, two research and ten Node tests passed. Initial circular import was corrected and documented.
- Phase 3B added isolated synthetic orchestration, mock authorization, evidence normalization, correlation and advisory assessment. Four new, five Phase 3A, five anomaly, two research and ten Node tests passed.
- Phase 3C added synthetic SQLite investigation history, reviewer feedback and offline calibration. Five new, four Phase 3B, five Phase 3A, five anomaly, two research and ten Node tests passed.
- Phase 4A added a loopback synthetic investigation dashboard and API. Six dashboard API tests, 21 prior Python tests and ten Node tests passed. Browser verification covered key views and mobile overview. An initial test-harness typo was corrected.

## 2026-12-01 — Phase 4B

Added locked Zesk branding, source audit, field mapping, versioned synthetic shadow integration, test coverage and desktop/mobile captures.

## 2026-12-01 Phase 5A.6 finalization checkpoint

Schema v4 binds RLS to database login; synthetic staging migrated with verified pre-promotion restore, and the authenticated desktop workflow and regressions passed. The current single DB identity is tenant-bound; multi-tenant routing is not implemented. Docker Scout requires sign-in; no base-image scan is claimed. Audit HMAC checkpoints detect saved-prefix tampering but do not protect keys/host. See PHASE_5A_6_COMPLETION_REPORT.md, DATABASE_TENANT_TRUST_BOUNDARY.md and HARDENED_STAGING_MIGRATION_REPORT.md for evidence, counts and readiness decisions. Synthetic Phase 5B requires explicit approval; real sandbox and production are NO-GO. No live data, public deployment, commit or push.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.

## 2 December 2026 — final security closure

All configured tenants now contribute to readiness. The 98 regression tests and three focused tests passed. Local container scanning awaits scanner installation and public database approval. Synthetic Phase 5B requires explicit approval. Real sandbox and production remain NO-GO. See [final closure status](FINAL_CLOSURE_STATUS.md).

## 2026-12-03 — Phase 6A audit and planning

Recorded current local main-app architecture, verified/proposed integration points, service contracts, security boundary, synthetic test plan, advisory-only shadow plan, rollback and Phase 6 roadmap. Main application untouched. Fresh local suite run: 148 passing tests. Current upstream revision refresh remains blocked by DNS/network access.
