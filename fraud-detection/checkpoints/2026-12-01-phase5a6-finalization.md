# Phase 5A.6 finalization checkpoint

## 2026-12-01 Phase 5A.6 finalization checkpoint

Schema v4 binds RLS to database login; synthetic staging migrated with verified pre-promotion restore, and the authenticated desktop workflow and regressions passed. The current single DB identity is tenant-bound; multi-tenant routing is not implemented. Docker Scout requires sign-in; no base-image scan is claimed. Audit HMAC checkpoints detect saved-prefix tampering but do not protect keys/host. See PHASE_5A_6_COMPLETION_REPORT.md, DATABASE_TENANT_TRUST_BOUNDARY.md and HARDENED_STAGING_MIGRATION_REPORT.md for evidence, counts and readiness decisions. Synthetic Phase 5B requires explicit approval; real sandbox and production are NO-GO. No live data, public deployment, commit or push.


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

Final source backup: ../backups/fraud-detection-20261201-182551-5a6-finalization.zip; verified ZIP integrity, SHA-256 d9ef8b28fde293a41558895e9ce05700024242ba928662a4d2267afc561b7d86. It contains the deliverables and checkpoint as of backup creation; this backup-location note was added afterwards. Eight selected Phase 1/1.5 research and completion documents matched the pre-change backup byte for byte.
