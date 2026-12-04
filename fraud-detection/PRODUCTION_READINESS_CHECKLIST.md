# Production gates

| Open requirement | Evidence needed to close |
|---|---|
| Identity and service security | Review delegated admin scopes, tenancy, assignment, signed audience-limited producer credentials, rotation, transport security, CSRF and revocation. |
| Provider access and consent | Written approval by platform, scope and creator. Verify ownership, comparable definitions, period, revisions, expiry and deletion. |
| Data rights and privacy | Confirm commercial rights per dataset, purposes, minimized fields, evidence access, redaction and privacy review. Web-session labels cannot validate fake views. |
| Retention and storage | Approve retention, deletion, legal holds, encrypted backups and tested restores. Evaluate PostgreSQL under concurrent ingestion, migrations and tenant isolation. |
| Investigation ownership | Set reviewer grants, assignment, appeal, quality review, escalation and separation from payout authority. |
| Measurement and calibration | Obtain representative authorized observations, labeled review outcomes and time-separated evaluation. Measure benign referrals and missing evidence; set acceptance thresholds with owners. |
| Monitoring and alerting | Instrument authorization failures, lag, retries, queue age, dead letters, stale provider revisions, drift and reviewer workload without logging private payloads. |
| Deployment and rollback | Staging end-to-end with main-app ACLs, rate/size limits, health probes, bounded jobs, independent flags, failure drills and reversible migrations. |
| Release authority | Obtain separate approval before enabling hooks, production credentials, data or model inference. |

Phase 5A continuation added explicit synthetic startup and limited SQLite append-only guards. Production auth, authorization, PostgreSQL, independent audit integrity, monitoring, retention and validated container runtime remain open. See SECURITY_REMEDIATION_TRACKER.md.

Phase 5A.3 adds a local opaque credential adapter. Real Zesk IdP integration, TLS, session lifecycle, production key handling, identity delegation and genuine service-attributed audit events remain unresolved.

Phase 5A.3 finalization records verified synthetic service initiators separately from internal engine actors. Authenticated browser verification is pending because automatic approval review was unavailable. Production identity-provider verification, security-event monitoring and independent audit integrity remain open.

Phase 5A.4 adds local process rate limits, partial tenant metrics and a non-destructive retention planner. Shared-peer throttling, distributed limits, full metrics, retention authorization policy, dispute integration, monitoring retention and production readiness remain open. Browser verification is pending.

Phase 5A.4 finalization improves local tenant quota separation, fixture processing counters and retention planning. Shared peer exhaustion, global/distributed quotas, real dispute events, correction-review states, production telemetry, external backup/log retention and browser verification remain open. No legal retention policy or production readiness is claimed.

Phase 5A.5 provides an unverified PostgreSQL schema draft and synthetic container definitions. The application remains SQLite-only. No actual PostgreSQL or Docker runtime verification, production database roles, RLS, live integration, recovery drills or production authentication was performed. Do not interpret these files as deployable production infrastructure.

Phase 5A.5 finalization verified an isolated PostgreSQL migration, limited storage methods, a restricted auditor role, rollback, container restart and synthetic dump/restore. The running application has not been connected to PostgreSQL. Production runtime role security, complete backend parity, security review, provider and identity integration and backup operations remain open. No production readiness is claimed.

PostgreSQL-backed synthetic staging was exercised using a restricted runtime, no SQLite volume, version-2 migration, shared storage tests, synthetic HTTP replay and separate restore. This is local infrastructure verification only. Real IdP/provider access, RLS or equivalent defense-in-depth, untrusted-database isolation, distributed limits, secret lifecycle, production workload and independent security review remain open.

Phase 5A.6 tested RLS and concurrency in a separate synthetic version-3 database. The preserved 4420 staging instance remains version 2. Real-provider ingestion remains blocked by shared-role tenant trust, production identity and transport, provider rights, retention and independent security review. See PROVIDER_INTEGRATION_READINESS_GATE.md.


## 2026-12-01 Phase 5A.6 finalization update (supersedes earlier status)

The synthetic staging database was backed up, restored to a separate database, checked and upgraded from schema 2 to 4. The original staging database was then upgraded transactionally and the isolated application rebuilt; authenticated HTTP checks and synthetic replay passed after restart. No volume or unrelated database was touched. The owner-only tenant-to-login mapping and RLS now bind access to PostgreSQL session_user, not merely a caller-controlled setting. Restricted database logins for two tenants were directly tested, including SELECT/INSERT/UPDATE/DELETE, context changes, role escalation, and concurrent isolation.

The application currently runs with a single tenant-bound database identity. Other tenants fail closed: connection selection/provisioning for a multi-tenant process is not implemented. Database owner, superuser, compromised host, or an application holding multiple tenant credentials remain privileged; separate protection and production identity integration are required. The v3 legacy exception is restricted to the specifically named synthetic security-test database outside secure-local mode.

An operator-keyed HMAC checkpoint detects changes to a saved audit prefix; disposable restored SQLite copies were altered, deleted from, reordered and truncated and verification failed as expected. This does not prevent tampering or protect against a compromised operator key, checkpoint, or host; separately administered storage and keys remain required. The PostgreSQL staging dump was independently restored and compared.

Verification: 71 standalone tests passed (61 Python including the new audit tampering test, 10 Node); 13 legacy PostgreSQL contract tests, 3 v4 PostgreSQL live tests, 3 tenant identity tests, and 4 staging HTTP tests passed. These are distinct test invocations, with a shared contract test included in the 13. An initial invocation with the wrong Python environment and sandbox restrictions failed; reruns with the existing appropriate environments and loopback access passed. Authenticated desktop browser inspection showed the synthetic queue, case, evidence and reviewer controls; mobile and an actual review submission were not rechecked. No independent penetration test was performed.

Dependency audit of PostgreSQL and ML requirements found no known vulnerabilities. Docker Scout image CVE scan could not complete without Docker account sign-in; no OS/base-image scan result is claimed. Production identity-provider verification, provider authorization and consent, approved retention, independent security review, secure backup/key ownership, vulnerability scanning, monitoring and multi-tenant deployment design remain open.

Pre-change source backup: ../backups/fraud-detection-20261201-181035-5a6-finalization-before.zip (SHA-256 c8116415e288eabbc94a41843c366bceca6a115a0b18e8cbed954c8ecdd5b76e). Synthetic pre-promotion database dump: /private/tmp/zesk_5a6_pre_promotion.dump, mode 0600, SHA-256 67fefc5041ff7f57adba8165d60e98d4abb6eae3a6c21477d4afba7590bc316a; restore verified in zesk_synthetic_prepromote. Temporary files are not long-term protected backup storage.

### Phase 5B readiness decisions

1. **Synthetic provider development: conditional GO only after explicit Phase 5B approval.** Verified controls: scoped synthetic authentication, database-bound RLS, staging migration and local regressions. Use only synthetic data and the currently bound tenant. Owner: development lead, not yet assigned. Approvals: user approval for Phase 5B and local test scope. Remaining defects: multi-tenant routing and incomplete browser/mobile and image scanning.
2. **Authorized real-provider sandbox: NO-GO.** External dependencies: provider access and sandbox agreement, creator consent, approved retention and deletion/hold rules, independent review, verified identity/tenant routing and operational ownership. Owners required: provider integration lead, security lead, privacy/data owner and operations lead; all unassigned. Data minimization, secrets management, access logging and revocation must be approved. Passing synthetic checks is not approval to ingest.
3. **Production provider integration: NO-GO.** In addition to sandbox gates: verified production identity provider and authorization, production secrets/key custody, separate backup and restore ownership, image/OS vulnerability remediation, monitoring and incident response, scaling and isolation validation, and independent security review. Owners: security, privacy, platform operations and product leadership, to be assigned. Formal approvals and production data protection controls are required.

Phase 5B has not started; no production readiness or independent penetration test is claimed.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.
