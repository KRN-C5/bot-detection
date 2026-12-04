# Phase 5A.6 targeted closure — synthetic environment

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).


## Implementation and scope

Added trusted tenant-to-database credential routing, session-user binding verification, elevated-role-membership rejection, a 16-connection process limit with no cross-request connection reuse, and tenant-aware dashboard, integration and operator entry points. `postgres/test_routing_live.py` exercises three distinct database identities on a fresh isolated PostgreSQL database. `staging/compose.postgres-tenants.yaml` mounts the synthetic tenant map and separate credentials. See MULTI_TENANT_ROUTING.md for configuration, rotation, deprovisioning and limits. No production identity integration is claimed.

The existing staging database remained at schema v4. Before updating, a custom-format dump was restored into `zesk_synthetic_restore20261202a` and all rows in 19 tables matched. The backup is `/private/tmp/zesk_targeted_20261202.dump`, SHA-256 `10b94d600cfb0df042fd088d3c9fa05c9ea5f8a3a11c520a2f676f610a78079f`, mode 0600. This temporary local file is not a production backup. Two separate restricted synthetic tenant logins and cases were added, and the staging container rebuilt using external secrets. After restart, all three tenants worked, the new synthetic decision persisted, and pre-existing tenant A records matched the restored backup across 18 tenant-scoped tables. PostgreSQL was used with no SQLite fallback. Staging is loopback only; volumes were retained and the unrelated port 5432 listener was not contacted.

## Verification

- 71 standalone tests passed: 61 Python plus 10 Node. No failures or skips in those runs.
- 19 existing PostgreSQL tests passed: 13 contract tests (including legacy v3 synthetic test mode), 3 live and 3 tenant identity tests. Four existing staging HTTP tests passed.
- Four new live PostgreSQL routing tests passed on a newly created isolated database with three tenant logins. They exercised concurrent identity selection, cross-tenant case and evidence denial, row-scoped operations, evidence revisions, decisions, audit attribution, holds and non-destructive retention dry runs, forbidden role switching, unknown/mismatched configuration, failed connections, password rotation, the 16-connection limit and authenticated concurrent HTTP isolation. Tests create disposable synthetic databases and cluster roles; they do not clean up existing data or volumes.
- Restored-copy and staging HTTP checks verified three authenticated tenants, denied cross-tenant investigations and decisions, denied a forged tenant body field, and verified an authorized decision, evidence and actor attribution. Two concurrent duplicate HTTP integration requests returned the same stored receipt. The service's HTTP server is single-threaded; this is not proof of simultaneous database processing. Earlier PostgreSQL contract concurrency runs use the synthetic legacy test database. Search and overview derive from the tenant-scoped case response; no independent server-side search or cross-tenant analytics endpoint exists to verify.
- Browser inspection at 390x844 covered the mobile overview and case details. On the restored copy, an authorized synthetic decision was submitted, persisted through reload, and appeared in evidence/audit history. Switching between two synthetic browser identities showed only the appropriate queue, and navigating to the other tenant's case returned FORBIDDEN. The cross-tenant decision POST was denied in HTTP tests. Screenshots were visually inspected in the browser but not saved as artifacts.

## Audit and scanning

The operator-keyed audit prefix checkpoint and its tampering tests remain in place. Store checkpoint and key under separately administered operator control outside application mounts and source backups. Verify signatures against a trusted retained checkpoint; rotate keys by recording key identifiers and independently protecting historical verification keys/checkpoints; test recovery and key custody before relying on this in production. This detects alterations to a checkpointed prefix only if the attacker cannot alter both history and trusted verification material; application-host or operator compromise is outside the guarantee. Independent ownership and recovery procedures are not yet established.

Docker Scout v1.28.0 previously requested Docker sign-in. The rebuilt application image is `sha256:3fff7293f9082d8402de42f49a4c27f70a5cffa4c3a7657a560e102b2909da25`; PostgreSQL image is `sha256:253815cf7579ffa05e1673d92e78d37273e61be0e4414e9a1449337d7925be94`. On 2026-12-02 the automated approval reviewer rejected scanning the rebuilt application with Scout because image metadata or contents could be transmitted to Docker without destination/account approval. Trivy, Grype, Syft and OSV-Scanner were not found locally. No container OS/base-image vulnerability result is claimed. Arrange an approved local scanner with a current vulnerability database or explicitly authorize the external destination; document vulnerabilities, applicability and remediation, then rescan.

## Readiness decisions

- Synthetic provider adapter development: conditional GO after explicit Phase 5B approval, limited to synthetic data and this local staging. The current synthetic event fixture is tenant-A-specific; `/ready` does not test every tenant. Local image scanning remains pending.
- Authorized real-provider sandbox ingestion: NO-GO until provider permission, creator consent, approved retention and legal holds, real identity/authorization integration, secret management, monitoring and independent security review are approved by assigned provider, privacy, platform and security owners.
- Production provider ingestion: NO-GO. Requires the sandbox gates plus production deployment, tenant isolation and connection-capacity design, independent security review, image scanning/remediation, secure checkpoint/key custody, monitoring, recovery and formal product/security/privacy approvals. Owners have not been assigned.

Phase 5B has not started. No real creator data, provider connection, public deployment, payout changes, automated reward decisions, dashboard redesign, commit or push occurred.

Final verified source backup: ../backups/fraud-detection-20261202-233615-targeted-final.zip. Credentials, operator keys, private data, dependencies and local database files are excluded. Archive integrity and contents were verified after creation.

## 2 December 2026 — final security closure

All configured tenants now contribute to readiness. The 98 regression tests and three focused tests passed. Local container scanning awaits scanner installation and public database approval. Synthetic Phase 5B requires explicit approval. Real sandbox and production remain NO-GO. See [final closure status](FINAL_CLOSURE_STATUS.md).
