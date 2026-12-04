# Decisions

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

Use exact civil-day slots and versioned source rows for multi-day totals. Derive cumulative net change only for compatible exact boundaries. Route hold/withdrawal conflicts to policy review. [Completion report](PHASE_5B_2_COMPLETION_REPORT.md)

## 3 December 2026 — Phase 5B.1

Use Pacific-day Analytics evidence for daily YouTube claims. Treat Instagram lifetime and TikTok snapshot counters as incomparable with daily claims. Scope grants and route fixtures through the existing investigation transaction. [Completion report](PHASE_5B_1_COMPLETION_REPORT.md)

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).


## Phase 5A.6

Use transaction-local RLS context as defense-in-depth in disposable v3 testing. Shared runtime can change the setting, so it is not an independent tenant security boundary.


## PostgreSQL backend completion

Select explicit SQLite or isolated PostgreSQL storage through the same Store business rules. Require a restricted non-owner PostgreSQL runtime and retain application-enforced tenant scope.


## Phase 5A.5 finalization

Keep PostgreSQL backend opt-in unavailable in the HTTP service until full contract and restricted runtime verification are complete.


## Phase 5A.5

Select independently owned PostgreSQL as the eventual production target; retain SQLite until a complete backend and isolated runtime verification exist.


## Phase 5A.4 finalization

Use separate verified-subject and tenant quotas behind a larger shared connection guard. Keep all destructive retention disabled.


## Phase 5A.4

Use bounded process-local synthetic rate limits and non-destructive retention planning; production distributed quotas and deletion require further design.


## Phase 5A.3 finalization

Attribute automated fixture changes to synthetic_integration_engine while preserving verified initiating service, role and request context in audit details.


## Phase 5A.3

Use a private server-side file of opaque high-entropy token digests for local synthetic verification; production identity delegation remains unchosen.


## Phase 5A continuation

Retain synthetic-only execution and SQLite for now. Append-only triggers guard accidental writes but do not secure against a database owner.


## 2026-12-01 — Isolated service boundary

Decision: use a separate delivery repository and service directory. Reason: preserve archived application work and payouts. Alternatives: modify the monolith or database. Evidence: AUDIT.md. Trade-off: integration remains untested. Reconsider after integration ownership and access are approved.

## 2026-12-01 — Node foundation

Decision: use Node built-ins for local validation. Reason: existing backend runtime and small I/O scope. Alternatives: FastAPI or hybrid. Evidence: TECH_STACK_EVALUATION.md. Trade-off: Python ML would require another runtime. Reconsider against measured workload and inference requirements.

## 2026-12-01 — Advisory provenance-first design

Decision: keep claims unverified, avoid payout control and propose human review. Alternatives: automated enforcement or financial integration. Evidence: DATA_AVAILABILITY_MATRIX.md and FRAUD_THREAT_MODEL.md. Trade-off: limited automation. Reconsider only with approved integration, independent evidence and evaluated policy.

## 2026-12-01 — Defer model and dataset use

Decision: keep research labels separate and defer training. Alternative: train on public bot or attribution datasets. Evidence: DATASET_RESEARCH.md and DATASET_POLICY.md. Trade-off: no model output now. Reconsider after rights, suitable outcomes and evaluation design are established.

## 2026-12-01 — Mock-only Phase 2A boundary

Decision: add a separate Node entry point with a synthetic provider and server-configured credential-to-tenant mapping. Reason: preserve the 17 original files and validate reconciliation without real data. Alternatives: alter the existing entry point or connect a live provider. Evidence: phase2a/API.md and PHASE_2A_COMPLETION_REPORT.md. Trade-offs: ephemeral single-process deduplication and mock authentication cannot support production. Reconsider after provider rights, durable storage and integration authorization are settled.

## 2026-12-01 — Isolated web-session experiment

Decision: use the 4.3 MB CC BY 4.0 Zenodo semantic-features CSV with NumPy and scikit-learn in an isolated environment. Reason: documented rights, manageable size and original session labels. Alternatives: TalkingData, Cresci and the ITI dataset, whose commercial rights are restricted or unresolved. Evidence: ml-research/DATASET_REGISTRY.md. Trade-offs: a single old library site, heuristic labels, no actor/time split and no video-view validation. Reconsider when approved, representative data and documented rights are available. No trained artifact was promoted or saved.

## 2026-12-01 — Synthetic MAD prototype

Decision: isolate a median/MAD velocity detector and retain other requested features as observations rather than unsupported fraud scores. Reason: small synthetic examples and lack of real labeled engagement. Alternatives: z-score, percentiles and Isolation Forest. Evidence: anomaly/EVALUATION.md and FEATURE_REGISTRY.md. Trade-off: regularity and ratio anomalies remain undetected and zero MAD abstains. Reconsider with authorized representative data, review outcomes, sufficient history and a defined operating objective.

## 2026-12-01 — Explainable synthetic rules and graph feasibility

Decision: keep configurable rules, category-separated evidence and a bounded standard-library graph summary isolated from CLIPX. Behavioral findings remain inconclusive. Alternatives: automated fraud scoring, a graph database or production integration. Evidence: phase3a/EVALUATION.md and GRAPH_FEASIBILITY.md. Trade-off: synthetic coverage has high benign finding rates, and caller scope and provider provenance are not verified. Reconsider after authorized data, tenant authentication, reviewer labels, bounded workloads and operational criteria exist.

## 2026-12-01 — Synthetic evidence orchestration

Decision: use an isolated Python callable with mock credential-to-tenant mapping and server-owned synthetic provider. Reuse Phase 3A rules, retain correlated evidence and keep ML and graph disabled. Alternatives: a Node/Python service boundary or production integration. Evidence: phase3b/CONTRACT.md and EVALUATION.md. Trade-off: in-process mock authorization, volatile fixtures and hash references cannot support production. Reconsider after approved provider rights, authentication, retention, revision lineage and deployment requirements exist.

## 2026-12-01 — Local SQLite synthetic investigation history

Decision: use SQLite and versioned SQL migration for isolated local investigation history. Reason: standard library, transactions, scoped foreign keys and restart persistence. Alternative: PostgreSQL. Evidence: phase3c/CONTRACT.md and EVALUATION.md. Trade-off: mock authorization, local file access and untested multi-writer behavior do not provide production security. Reconsider PostgreSQL for an approved shared service with explicit identity, retention, backup and concurrency requirements.

## 2026-12-01 — Local dashboard stack

Decision: build an isolated loopback Python standard-library API and browser-native frontend with SQLite and SVG charts. Reason: reuse the existing Python store and orchestrator without a package install or additional server. Alternatives: React, TypeScript, Vite, Tailwind and Recharts. Evidence: dashboard/ARCHITECTURE.md and PHASE_4A_COMPLETION_REPORT.md. Trade-off: native components need manual maintenance; mock security and a single-thread server are unsuitable for production. Reconsider the existing CLIPX React stack when a shared integration is authorized.

## 2026-12-01 — Phase 4B

Use the archived Logo styling and font. Consume advisory events asynchronously via an independent worker and internal API. Keep synthetic shadow receipts and case revisions in one transaction. Final local integration build owns shadow-v1.sqlite. See INTEGRATION_ARCHITECTURE.md.

## 2026-12-01 Phase 5A.6 finalization checkpoint

Schema v4 binds RLS to database login; synthetic staging migrated with verified pre-promotion restore, and the authenticated desktop workflow and regressions passed. The current single DB identity is tenant-bound; multi-tenant routing is not implemented. Docker Scout requires sign-in; no base-image scan is claimed. Audit HMAC checkpoints detect saved-prefix tampering but do not protect keys/host. See PHASE_5A_6_COMPLETION_REPORT.md, DATABASE_TENANT_TRUST_BOUNDARY.md and HARDENED_STAGING_MIGRATION_REPORT.md for evidence, counts and readiness decisions. Synthetic Phase 5B requires explicit approval; real sandbox and production are NO-GO. No live data, public deployment, commit or push.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.

## 2 December 2026 — final security closure

All configured tenants now contribute to readiness. The 98 regression tests and three focused tests passed. Local container scanning awaits scanner installation and public database approval. Synthetic Phase 5B requires explicit approval. Real sandbox and production remain NO-GO. See [final closure status](FINAL_CLOSURE_STATUS.md).

## 3 December 2026 — Phase 6A integration boundary

Keep fraud intelligence as a separate advisory service. Derive tenant, campaign, creator and submission identity from trusted Zesk authorization and database relationships. Use an independent asynchronous delivery path; ordinary submission, settlement, wallet and payout flows must survive service outages. Do not conflate existing Zesk `RiskAssessment` with fraud-service advisory state. Keep campaigner response status-only and administrator evidence access separately authorized. These are proposals; no integration is implemented. Local audit used the transformation branch; fresh upstream tip refresh is blocked by current network DNS. See `PHASE_6A_COMPLETION_REPORT.md`.


## 3 December 2026 — Phase 6B

- Approved and completed isolated synthetic communication only. Fraud service remains separate and advisory. No real submission workflow, provider or financial decision is connected.
- Keep original main Zesk checkout unchanged; continue only in the source snapshot recorded by `phase6b/zesk-snapshot/PHASE6B_SOURCE_MANIFEST.md`.
- Local synthetic credentials and schema-v4 tenant-bound PostgreSQL roles are not a production identity solution. New design/security approval is required before real sandbox or production.
- Docker staging was internal-only; PostgreSQL had no host port. Live E2E used the fixture outbox HTTP harness; no bridge/egress relaxation was added for host Node.
- Phase 5C operational referral policy, thresholds, sealed evaluation and dashboard requirements remain unchanged.
- 148 baseline + 19 focused tests passed. Phase 6C requires explicit authorization and is not started.


## 3 December 2026 — Phase 6C decisions

- Synthetic submission delivery is opt-in, limited to allowlisted demo YouTube IDs, transactionally queued, tenant-bound by service credential, and advisory-only. No source identity or tenant ID crosses the event envelope.
- Outbox occurrence time is fixed at enqueue for replay stability; retries are bounded and later same-submission events wait for earlier delivery.
- The current Zesk schema has no creator claimed-period field; comparison uses an explicitly synthetic provider fixture, not the app's manual snapshot as a creator claim.
- Snapshot `bd4b2f7` was current at implementation start; upstream advanced during the task to `aa39a6c` with overlapping source changes. Preserve both and reconcile before follow-on work.
- Full app DB E2E and admin evidence proxy remain gates; Phase6D, real providers, and production are not approved.
