# Phase 5A.6 final security closure, 2 December 2026

## 3 December 2026 — current security closure

Offline scans and rebuilds are complete. The final application image has 2 critical and 94 high package findings. PostgreSQL has 4 critical and 134 high. The 98 regression tests and 3 readiness tests passed after staging promotion. Synthetic-only Phase 5B requires explicit approval. Real-provider ingestion and production remain blocked. See [scan evidence and residual risks](CONTAINER_SCAN_REPORT.md).

Pre-remediation source baseline `fraud-detection-20261202-234449-security-final.zip` passed ZIP integrity checks. The approved design files matched it byte for byte. Final allowlisted source archive in the sibling backups directory: `fraud-detection-20261203-141023-scan-final.zip`.


The isolated staging service probes every tenant listed in its private map. Each probe opens a fresh, restricted PostgreSQL session, checks the schema and authenticated tenant binding, then closes it. A single background sweep uses at most four workers within the existing 16-connection process limit. Connection and semaphore waits are each bounded at three seconds, with a two-second SQL statement timeout. At most 100 configured tenants are accepted. Sweeps start on demand at most once per 15 seconds. HTTP requests read a cached result. Initial and older-than-60-second results fail closed until a sweep finishes.

Public GET /ready returns ready (200) when all logins work, degraded (200) when some work, or unavailable (503) when none work or the result is stale. A partial outage therefore leaves the process available to healthy tenants. GET /api/tenant-readiness authenticates an administrator and returns the aggregate status and a boolean for that administrator’s tenant only. Probe errors and credentials are omitted. The authenticated integration readiness endpoint retains its own service-specific check.

All 98 prior tests passed: 71 standalone, 19 PostgreSQL, four staging HTTP and four live routing tests. Three new focused readiness tests passed. A separate live check used a temporary map on the restored database, with three, two and zero working logins; each returned the expected aggregate and individual results. Staging returned 200 to its administrator and 403 to a reviewer and an anonymous caller for the diagnostic endpoint. No final test failures or skips.

Container scanning is OPEN. On 2 December no Trivy or Grype executable on PATH, cached scanner image, or vulnerability database at the checked standard locations was found. Actual staging image IDs: application sha256:f7021a70c8ec18a35aab22b06f2e1308f7d73c9c8406f5722dbf755ad7bfbcab and PostgreSQL sha256:253815cf7579ffa05e1673d92e78d37273e61be0e4414e9a1449337d7925be94. Scanner version, database freshness, vulnerability counts and severity remain unknown. No CVE remediation or rescan was possible. The application rebuild includes the readiness change. Proposed approved procedure: obtain a verified official Trivy distribution and public definitions separately, then scan private local image archives in a network-disabled environment with telemetry, DB updates and online dependency lookups disabled. Verify settings against the actual installed version before handing it the images.

Synthetic Phase 5B adapter work receives a conditional GO on explicit user approval for isolated synthetic fixtures with no live credentials, external exposure or provider access. Continue to gate real-provider sandbox ingestion on provider authorization, consent, retention approval, identity integration and independent security review. Production integration is NO-GO and also requires completed image risk assessment and production operations approval. Phase 5B has not started.

Pre-change source archive fraud-detection-20261202-234207-security-before.zip was byte-verified. Product requirements, visibility and brand files matched that archive; the proposed Phase 5D milestone is present.
