# Phase 5A security audit

Scope: standalone synthetic dashboard, shadow adapter and SQLite store as present at Phase 4B. Severity describes consequence if deployed with real data. The current service is restricted to loopback and synthetic fixtures. Main application deployment and environment were not inspected in this audit.

## Confirmed findings

| Severity | Area and evidence | Remediation and verification |
|---|---|---|
| Critical | Authentication and session management: dashboard/app.py TOKENS and integration/shadow.py TOKEN contain publicly known static credentials. dashboard/static/index.html lets a user choose a mock identity. Anyone with local access can impersonate an administrator or assigned reviewer. No expiry, revocation or session management exists. | Replace with verified short-lived identities, scoped permissions and revocation at a trusted authorization boundary. Source inspection confirms issue. Existing mock authorization tests do not validate production identity. |
| High | Authorization and tenant scope: phase3c/store.py maps mock token directly to tenant and assigned actor. Fixed synthetic fixtures do not validate real organization membership or delegation. | Require server-verified tenant grants for every request and assigned-reviewer checks. Existing dashboard and integration tests passed cross-tenant denial with mock credentials. |
| High | Integrity: SQLite audit, evidence and assessments are writable by the process and local filesystem users. phase3c/store.py writes ordinary rows without append-only enforcement or tamper evidence. | Introduce least-privilege production database roles, immutable audit records, authenticated provenance and independent integrity monitoring. No tamper-resistance test performed. |
| High | Resource exhaustion: dashboard/app.py uses single-threaded HTTPServer and reads a declared request body without an explicit socket deadline. overview loads every case and its full history. ShadowHandler sets a timeout, but inherited dashboard handler does not. There is no rate limit or pagination on the API. | Use a production server with connection/read deadlines, bounded workers, rate and size limits, pagination and load tests. Confirmed by source inspection, no load test performed. |
| High | CSRF and local impersonation: dashboard/app.py checks Origin on POST, but the public mock bearer tokens and role selection are available to any local process. Origin headers are not an authentication mechanism for non-browser clients. | Use authenticated sessions, CSRF tokens for cookie-backed mutations, origin checks, and local service access controls. Existing tests verify an origin rejection only. |
| Medium | XSS defense in depth: dashboard/static/app.js renders HTML via innerHTML and uses esc for interpolated values. dashboard/app.py supplies no Content-Security-Policy. Escaping coverage has not been comprehensively verified. | Prefer safe DOM APIs, audit all interpolations, deploy restrictive CSP and add context-specific injection tests. No XSS exploit established. |
| Medium | Information disclosure: BaseHTTPRequestHandler defaults may expose server and Python version through response headers. The API returns case histories to any valid mock tenant identity. Error details are sanitized. | Suppress unnecessary headers, implement least-privilege case access and privacy-preserving logs. Existing dashboard tests verify sanitized failure responses. |
| Medium | Dependency vulnerabilities: integration/requirements.txt declares standard library only. Research dependencies are pinned in ml-research/requirements.txt, but no current advisory database scan was performed. Runtime Python and Node versions require supported-version and vulnerability review. | Run authenticated dependency and runtime advisory scans with an SBOM in an approved staging pipeline. No vulnerability-free claim is supported. |
| Medium | Input validation: HTTP JSON request size and known keys are bounded, but review text and list contents have no independent semantic length limit. Duplicate JSON keys are accepted by the standard parser. | Add per-field limits, strict schemas, duplicate-key rejection and contract tests before real ingestion. Source inspection only. |
| Medium | Secrets and storage: runtime DB uses normal local SQLite file permissions inherited from the process umask, with no application encryption or retention enforcement. Current literals are demo credentials, not production secrets. | Provision managed secrets, restrictive permissions, encrypted storage and approved retention/deletion controls. No secrets scan or real-data examination performed. |

## Reviewed controls and unconfirmed risks

SQL values in reviewed dashboard, integration and store paths use SQLite parameter binding. Store.read concatenates table names from a fixed internal tuple. No SQL injection was demonstrated. Continue testing every future dynamic query.

The dashboard limits request body size and requires JSON, and the integration adapter allowlists exact fixture envelopes. Neither validates a real provider's authorization. No live-provider or production tenant test was performed. Evidence references and corrections have transactional lineage, but transactionality alone does not prove authenticity or tamper resistance.

The system uses loopback HTTP without TLS. Local interception or malicious local software remains a threat depending on the host. Public exposure, browser-based XSS, credential theft and provider forgery were not tested and are hypothetical deployment risks. The loopback server and fixture credentials are unsuitable for staging with actual data.

## Verification

On 2026-12-01, dashboard tests 6/6, shadow integration tests 8/8 and Phase 3C store tests 5/5 passed on loopback. These tests exercise mock roles, rejected origins, cross-tenant isolation, corrections and replay. They are not penetration testing or production security certification. No code or infrastructure hardening was implemented by this audit. No deployment, provider access, vulnerability database scan or main-app integration was performed.

Backup: ../backups/fraud-detection-20261201-161653-phase5a.zip, 148 files. ZIP CRC and byte-for-byte comparison passed. SHA-256 530c8875b725424dd634614179118d177cca40a90ccfa9d33f6de13f17186f07. Runtime data, credentials and dependencies excluded.
