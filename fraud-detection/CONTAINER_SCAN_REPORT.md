# Offline container scan and remediation

Completed 3 December 2026 in isolated synthetic staging. Both running image digests matched the final scanned archives. Counts below are package/advisory occurrences per image. Repeated advisories can affect several packages or images.

| Local archive | Critical | High | Medium | Low | Unknown | Total | With listed fix |
|---|---:|---:|---:|---:|---:|---:|---:|
| Application before | 9 | 139 | 218 | 164 | 16 | 546 | 169 |
| Application rebuilt | 2 | 94 | 152 | 120 | 9 | 377 | 0 |
| PostgreSQL before | 23 | 236 | 388 | 248 | 25 | 920 | 390 |
| PostgreSQL rebuilt | 4 | 134 | 255 | 206 | 16 | 615 | 61 |

## Provenance and offline verification

The temporary Apple Silicon build of Trivy 0.77.0 came from Aqua Security's official release. Its archive matched the published SHA-256 checksum `83a0ed9b360e31c07b9bdfed3dadea01136f83fbe3b7f6f57112b2aa033783c5`. Cosign 3.1.6, checked against its official release digest, verified the archive's published Sigstore bundle with the GitHub Actions issuer and Aqua release workflow identity. [Official Trivy release](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0)

Trivy fetched public schema-2 definitions from `ghcr.io/aquasecurity/trivy-db:2`. Metadata gave an update time of 2 December 12:55:38 UTC, download time of 2 December 18:39:54 UTC and next update of 3 December 12:55:38 UTC. Baseline scans ran on 2 December at 18:40 UTC and final scans on 3 December at 08:34 UTC, both inside that validity interval.

Private local Docker image archives were read with `--input`. macOS sandbox-exec enforced `(version 1)(allow default)(deny network*)`; a loopback connection probe returned EPERM. Scans used `--scanners vuln --disable-telemetry --offline-scan --skip-db-update --skip-java-db-update --skip-check-update --skip-version-check --skip-vex-repo-update`. Only local archive and cached database inputs were used during analysis. No Docker Scout invocation or remote scan. Temporary archives and raw results are excluded from the source backup.

| Image | Archive digest (sha256) | Trivy configuration digest (sha256) |
|---|---|---|
| Application baseline | `f7021a70c8ec18a35aab22b06f2e1308f7d73c9c8406f5722dbf755ad7bfbcab` | `e765b52709e7000a417743481d4050a6ce0b6f0b50023f700d496bff7308795d` |
| PostgreSQL baseline | `253815cf7579ffa05e1673d92e78d37273e61be0e4414e9a1449337d7925be94` | `3ddb45e650f78fce89db773ddd67e1d86568e3b9d369832ce7a8934fc848a58a` |
| Application final | `004ee943a01af0a54a30604a17ad6ba9eb400703c004e0ff154660a50a10144f` | `f47de7ed38b24d196b974e9b6d0329f4d5d27395f00af5825be3b45aa6554892` |
| PostgreSQL final | `7d5d2d1b60a1030af6bf3de995d8eb1d980887a1de7dc3ed7cca807ba64baef1` | `e71047da13610dbe8c0c2bbe0eb7a9cfa00a075beb2e3a0f23865c3a2efeaff9` |

## Applicability and remaining work

The application build pins a refreshed Python 3.12 Bookworm base, updates PAM, zlib and zstd packages and removes pip after installing the runtime driver. The PostgreSQL build pins a refreshed upstream PostgreSQL 16 Bookworm base and updates the same OS package families. Both final images report Debian 12.15. Final application findings cover 377 Debian package records and zero detected Python package advisories. PostgreSQL has 554 Debian package records and 61 embedded Go dependency records.

| Residual critical advisory | Installed component | Assessment and action |
|---|---|---|
| CVE-2025-7458 | libsqlite3-0, both images | Debian marks affected. No fixed version listed. Track Debian updates and review use of SQLite with untrusted inputs. |
| CVE-2023-45853 | zlib1g, both images | Debian status will_not_fix. Validate affected functionality against the distributed binary before any suppression. |
| CVE-2026-6653 | libxml2, PostgreSQL | Debian status fix_deferred. Review XML processing exposure and monitor the Bookworm advisory. |
| CVE-2025-68121 | Go standard library in gosu, PostgreSQL | A fixed Go version exists. Debian library upgrades do not replace this embedded code. Qualify an upstream helper built with fixed dependencies and verify privilege-drop startup and data-volume compatibility. |

Gosu is the PostgreSQL startup privilege-drop helper. Its 61 records with listed fixes comprise 1 critical, 25 high, 31 medium, 3 low and 1 unknown. A Go module fix does not establish the availability of a compatible packaged helper. Reachability through this helper and application-level exploitability remain unverified. All other residual records have no fixed version listed by this database. No advisory was suppressed. The inventory records each package, installed version, advisory, severity, vendor status, candidate fixed versions and reference. [Finding inventory](CONTAINER_SCAN_FINDINGS.csv)

## Regression and recovery

After the final rebuild, 71 standalone tests, 19 PostgreSQL tests (13 contract, 3 live and 3 identity), 4 staging HTTP tests, 4 live routing tests and 3 readiness tests passed. Total 101 passed, zero failures or skips. The HTTP suites verified the persisted synthetic reviewer decision and role restrictions. Readiness cases covered all healthy, one unavailable and all unavailable. Earlier live staging verification covered three, two and zero working tenant logins and administrator-only diagnostics. Public readiness returns 200 ready or degraded and 503 unavailable, including stale results.

Staging retained its named data volume. The pre-promotion database dump was restored into a separate synthetic database. Its SHA-256 was `28b2c7df40ae16e16283ec1ae026ed946c6867a68337e17da5fe7e59b7961219`. The dump stays outside the source archive. Product design, role visibility, brand files and the Phase 5D milestone are preserved.

## Gate decision

Isolated synthetic Phase 5B adapter development is eligible for separate explicit approval with fixture data, no provider credentials and no public exposure. Real-provider sandbox ingestion and production integration are NO-GO. Open work includes the residual image findings, provider rights and consent, retention and review ownership, production identity and transport, independent security review and operational sign-off. Phase 5B has not begun.
