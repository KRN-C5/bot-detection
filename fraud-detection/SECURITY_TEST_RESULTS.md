# Security test results

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).


Executed 2026-12-01 against local synthetic data:

- SQLite and synthetic HTTP: 70 tests passed, including previous 68 plus audit-checkpoint and credential-rotation tests.
- PostgreSQL storage/security: 16 tests passed in the separate version-3 security database. The 13 shared-contract tests include one that runs against both SQLite and PostgreSQL. The three previous live tests ran using the dedicated test database and a synthetic migration owner. Restricted-role tests checked missing context, scoped SELECT/INSERT/UPDATE, effective DELETE and schema privileges, tenant reset, historical chains and concurrent operations.
- Prior PostgreSQL-backed HTTP: two tests passed against the preserved schema-2 staging container on 4420. Separate version-3 security HTTP: two tests passed on 4422 for direct access, cross-tenant denial, a bounded SQL-injection-shaped path and duplicate JSON keys. The duplicate-key test uses a valid final value so that ordinary last-key parsing would accept it. A confirmed integration duplicate-key validation gap was corrected.
- Two independent processes replayed the same synthetic event with one resulting investigation and assessment. Independent connections tested competing revisions, review transitions and hold creation. Transaction rollback and credential replacement on reload were checked.
- Scanner and container results are in DEPENDENCY_SECURITY_REPORT.md. Docker Scout image analysis did not run because Docker login was required.

No independent penetration test was performed. Browser XSS execution, comprehensive adversarial payloads, network-response-loss retry, distributed rate limiting and all possible roles and endpoint combinations were not tested. Desktop, mobile and authenticated browser verification remain pending; see AUTHENTICATED_BROWSER_VERIFICATION.md and OPERATIONS_BROWSER_VERIFICATION.md. No passwords or tokens were included in test results.


## 2026-12-01 Phase 5A.6 finalization update (supersedes earlier status)

The synthetic staging database was backed up, restored to a separate database, checked and upgraded from schema 2 to 4. The original staging database was then upgraded transactionally and the isolated application rebuilt; authenticated HTTP checks and synthetic replay passed after restart. No volume or unrelated database was touched. The owner-only tenant-to-login mapping and RLS now bind access to PostgreSQL session_user, not merely a caller-controlled setting. Restricted database logins for two tenants were directly tested, including SELECT/INSERT/UPDATE/DELETE, context changes, role escalation, and concurrent isolation.

The application currently runs with a single tenant-bound database identity. Other tenants fail closed: connection selection/provisioning for a multi-tenant process is not implemented. Database owner, superuser, compromised host, or an application holding multiple tenant credentials remain privileged; separate protection and production identity integration are required. The v3 legacy exception is restricted to the specifically named synthetic security-test database outside secure-local mode.

An operator-keyed HMAC checkpoint detects changes to a saved audit prefix; disposable restored SQLite copies were altered, deleted from, reordered and truncated and verification failed as expected. This does not prevent tampering or protect against a compromised operator key, checkpoint, or host; separately administered storage and keys remain required. The PostgreSQL staging dump was independently restored and compared.

Verification: 71 standalone tests passed (61 Python including the new audit tampering test, 10 Node); 13 legacy PostgreSQL contract tests, 3 v4 PostgreSQL live tests, 3 tenant identity tests, and 4 staging HTTP tests passed. These are distinct test invocations, with a shared contract test included in the 13. An initial invocation with the wrong Python environment and sandbox restrictions failed; reruns with the existing appropriate environments and loopback access passed. Authenticated desktop browser inspection showed the synthetic queue, case, evidence and reviewer controls; mobile and an actual review submission were not rechecked. No independent penetration test was performed.

Dependency audit of PostgreSQL and ML requirements found no known vulnerabilities. Docker Scout image CVE scan could not complete without Docker account sign-in; no OS/base-image scan result is claimed. Production identity-provider verification, provider authorization and consent, approved retention, independent security review, secure backup/key ownership, vulnerability scanning, monitoring and multi-tenant deployment design remain open.

Pre-change source backup: ../backups/fraud-detection-20261201-181035-5a6-finalization-before.zip (SHA-256 c8116415e288eabbc94a41843c366bceca6a115a0b18e8cbed954c8ecdd5b76e). Synthetic pre-promotion database dump: /private/tmp/zesk_5a6_pre_promotion.dump, mode 0600, SHA-256 67fefc5041ff7f57adba8165d60e98d4abb6eae3a6c21477d4afba7590bc316a; restore verified in zesk_synthetic_prepromote. Temporary files are not long-term protected backup storage.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.
