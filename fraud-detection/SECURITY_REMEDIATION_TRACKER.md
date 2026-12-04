# Phase 5A remediation tracker

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).


Severity refers to production exposure. The implemented server remains synthetic-only.

| ID | Severity | Files | Remediation and verification | Status and limitations |
|---|---|---|---|---|
| AUTH-01 | Critical | dashboard/app.py, integration/shadow.py | Startup rejects missing or non-synthetic ZESK_MODE; staging/test_safety.py. | Partial. Existing demo credentials still authenticate inside explicit synthetic mode. No production credential verification, rotation, expiry or service identity. |
| TENANT-01 | High | phase3c/store.py, integration/test_shadow.py | Existing server-side mock scope and negative tests. | Partial. Real organization grants and delegated identity absent. |
| INTEGRITY-01 | High | phase3c/store.py, staging/test_safety.py | Append-only SQLite triggers block ordinary UPDATE and DELETE of history. Verified update/delete and restore. | Partial. Owner may remove triggers or replace database. No cryptographic authenticity or independent audit store. |
| DOS-01 | High | dashboard/app.py | Existing body limits, five-second socket timeout, 2,048-character top-level string and 100-item list limits, duplicate-key rejection. | Partial. No rate limiting, query pagination, bounded worker pool or workload validation. Socket timeout is per operation. |
| CSRF-01 | High | dashboard/app.py | Existing origin and JSON checks, plus explicit synthetic mode. Existing tests pass. | Partial. Mock bearer credentials remain public; trusted session and CSRF token required for production. |
| XSS-01 | Medium | dashboard/app.py | CSP added to HTML and JSON; existing output escaping. | Partial. Inline styles allowed and comprehensive XSS tests pending. |
| DB-01 | High | staging/backup.py, staging/test_safety.py | SQLite online backup to a new 0600 file, integrity check and restoration test. | Partial. PostgreSQL backend, concurrent load, encrypted backups and deletion policy remain open. |
| DEP-01 | Medium | DEPENDENCY_SECURITY_REPORT.md | pip-audit scan of pinned research dependencies. | Partial. No npm lockfile or npm dependency tree for service. Image and runtime scanning pending. |
| OPS-01 | High | staging/Dockerfile, staging/compose.yaml | Local synthetic image with resource constraints and loopback host port. | Partial. Docker unavailable locally. No production deployment or verified startup. |
| PRIV-01 | Medium | DATA_RETENTION_POLICY_DRAFT.md | Deletion remains disabled. | Partial. No configurable retention mechanism or access log. |

## Phase 5A.3 update

AUTH-01 and TENANT-01 have a locally tested secure-local opaque credential adapter, role gates and two-tenant negative tests. Production IdP, service delegation and actual organization mapping remain open. The fixed-fixture integration uses internal mock actors for store audit entries; no real integration is approved.

## Phase 5A.3 finalization

Synthetic service actor propagation and reviewer attribution are implemented and covered by local integration tests. Historic mock rows remain intact. Case-less errors and replays do not produce a security-event audit entry. Production identity and independent audit integrity remain open.

## Phase 5A.4

DOS-01 is partially remediated by bounded process-local token buckets and retry responses. Shared pre-auth peer quotas, unbounded case queries and single-process resets remain. OPS-01 has process counters and allowlisted structured logs, but many requested operational metrics and alerting remain absent. PRIV-01 has tenant-scoped synthetic holds and dry-run planning with deletion unavailable; production retention, disputes, correction holds, audit retention and backup retention remain open.

## Phase 5A.4 finalization

Authenticated subjects and tenants have separate verified route buckets, behind a larger shared direct-peer guard. Additional local metrics cover successful fixture processing, replays, assessments and provider availability. Retention planning now classifies the existing major record classes and reports automatic active-case and revision protections. External disputes, shared distributed quotas, full production telemetry and deletion authorization remain unresolved.

## Phase 5A.5

DOS-01 now includes a process-wide token bucket and one-request-at-a-time synthetic processing; multi-worker enforcement, load testing and shared resource exhaustion remain production work. Correction review and a fixed-fixture dispute preservation interface were added. PostgreSQL migration and parameterized preparation helpers are incomplete, unintegrated and unverified. Database permissions, production identity, observability, durable independent audit and deployment hardening remain open.

## Phase 5A.5 finalization

Experimental PostgreSQL case, assignment, decision and evidence revision methods were added and tested against an isolated container. A restricted read-only auditor role was actually denied audit deletion. Full runtime role separation, production tenant enforcement, complete storage contract, API integration, backup policy and PostgreSQL application staging remain unresolved. The application fails closed when a non-SQLite backend is selected.

## PostgreSQL backend completion update

The HTTP and fixture integration paths now run against PostgreSQL through the shared Store contract with a restricted non-owner runtime role. Isolated role checks confirm no audit UPDATE/DELETE, schema CREATE or audit grant option. Application queries enforce tenant scope; database RLS is absent. Independent audit integrity, production identity, distributed rate limits, complete backend conformance across all races and security review remain open.

## Phase 5A.6

Added forced tenant RLS migration and per-transaction scope in a separate synthetic security database; current port-4420 staging remains pre-RLS. Fixed integration duplicate JSON key acceptance and ambiguous revision-chain extension. Added a local audit-prefix checksum facility and live multi-process replay tests. A shared SQL role can set arbitrary tenant scope, so an independent production boundary and audit anchoring remain high-priority requirements. Browser verification and image-OS scanning remain incomplete.


## 2026-12-01 Phase 5A.6 finalization update (supersedes earlier status)

The synthetic staging database was backed up, restored to a separate database, checked and upgraded from schema 2 to 4. The original staging database was then upgraded transactionally and the isolated application rebuilt; authenticated HTTP checks and synthetic replay passed after restart. No volume or unrelated database was touched. The owner-only tenant-to-login mapping and RLS now bind access to PostgreSQL session_user, not merely a caller-controlled setting. Restricted database logins for two tenants were directly tested, including SELECT/INSERT/UPDATE/DELETE, context changes, role escalation, and concurrent isolation.

The application currently runs with a single tenant-bound database identity. Other tenants fail closed: connection selection/provisioning for a multi-tenant process is not implemented. Database owner, superuser, compromised host, or an application holding multiple tenant credentials remain privileged; separate protection and production identity integration are required. The v3 legacy exception is restricted to the specifically named synthetic security-test database outside secure-local mode.

An operator-keyed HMAC checkpoint detects changes to a saved audit prefix; disposable restored SQLite copies were altered, deleted from, reordered and truncated and verification failed as expected. This does not prevent tampering or protect against a compromised operator key, checkpoint, or host; separately administered storage and keys remain required. The PostgreSQL staging dump was independently restored and compared.

Verification: 71 standalone tests passed (61 Python including the new audit tampering test, 10 Node); 13 legacy PostgreSQL contract tests, 3 v4 PostgreSQL live tests, 3 tenant identity tests, and 4 staging HTTP tests passed. These are distinct test invocations, with a shared contract test included in the 13. An initial invocation with the wrong Python environment and sandbox restrictions failed; reruns with the existing appropriate environments and loopback access passed. Authenticated desktop browser inspection showed the synthetic queue, case, evidence and reviewer controls; mobile and an actual review submission were not rechecked. No independent penetration test was performed.

Dependency audit of PostgreSQL and ML requirements found no known vulnerabilities. Docker Scout image CVE scan could not complete without Docker account sign-in; no OS/base-image scan result is claimed. Production identity-provider verification, provider authorization and consent, approved retention, independent security review, secure backup/key ownership, vulnerability scanning, monitoring and multi-tenant deployment design remain open.

Pre-change source backup: ../backups/fraud-detection-20261201-181035-5a6-finalization-before.zip (SHA-256 c8116415e288eabbc94a41843c366bceca6a115a0b18e8cbed954c8ecdd5b76e). Synthetic pre-promotion database dump: /private/tmp/zesk_5a6_pre_promotion.dump, mode 0600, SHA-256 67fefc5041ff7f57adba8165d60e98d4abb6eae3a6c21477d4afba7590bc316a; restore verified in zesk_synthetic_prepromote. Temporary files are not long-term protected backup storage.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.

## 2 December 2026 — final security closure

All configured tenants now contribute to readiness. The 98 regression tests and three focused tests passed. Local container scanning awaits scanner installation and public database approval. Synthetic Phase 5B requires explicit approval. Real sandbox and production remain NO-GO. See [final closure status](FINAL_CLOSURE_STATUS.md).
