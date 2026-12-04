---
status: active
verified_against: apps/api/src/app.ts, apps/api/src/http/context.ts, packages/auth/src/*, packages/integrations/src/crypto.ts
owner: security
---

# Security

## 1. Threat model

| Asset | Threat | Control |
|---|---|---|
| Creator wallet balance | Forged withdrawal, replay, race | Ledger balance check inside transaction, idempotency keys, row locks, one active withdrawal |
| Brand funds | Underpayment, quote tampering | Server-calculated quotes and order amounts, webhook signature verification |
| Session | Token theft, fixation, CSRF | HttpOnly cookies, rotation, CSRF double-submit, SameSite=Lax |
| Payout account data | Database leak | AES-256-GCM encryption at rest, masked UI, no full number in logs |
| Admin actions | Insider fraud | RBAC, maker-checker on money movement, append-only audit log |
| Public API | Scraping, brute force | Rate limits, auth limiter, generic auth errors |
| Webhook | Spoofed capture | HMAC signature over raw body, unique provider event ID |

## 2. Authentication

- Passwords are hashed with Argon2id. Parameters live in `packages/auth`; rehash-on-login is supported.
- Login returns a generic `Email or password is incorrect.` for both unknown email and bad password. A dummy hash check burns comparable time for unknown emails.
- Access token: signed JWT, 15-minute TTL, contains `sub`, `sid`, `wid`, `roles`, `iss`, `aud`.
- Refresh token: opaque 256-bit value, stored hashed, 30-day TTL, rotated on every use.
- Reuse of a rotated refresh token revokes the session family.
- Cookies: `HttpOnly`, `SameSite=Lax`, `Secure` when `COOKIE_SECURE=1`, scoped paths. Access and CSRF cookies are path `/`; refresh is scoped to `/api/v1/auth`.
- Logout revokes the session row and clears cookies.
- Suspended users are rejected at login and at the auth guard.
- Session list and per-session revocation are available to the account owner.

## 3. CSRF

- Every state-changing request under `/api/v1` requires `x-csrf-token` to match the `clipx_csrf` cookie.
- The token is issued at login and refresh and is readable by the web app only.
- CORS allows only `APP_URL` with credentials.
- Webhook routes are exempt because they use provider signatures, not cookies.
- A missing or mismatched token returns `403 CSRF_INVALID` before the route runs.

## 4. Authorization

- Permission strings are defined once in `packages/auth/src/permissions.ts`.
- Roles: creator, brand owner/admin/moderator/analyst/member, agency, platform admin, finance, support, moderator.
- `requirePermission` runs on every protected route.
- Object ownership is checked in the route: a brand may only read or review submissions for its own campaigns; a creator may only read or withdraw their own money.
- The UI hides actions the role cannot perform, but the server is the enforcement point.
- Admin money movement requires maker-checker: the actor who posted a payout round cannot release it, and the release endpoint requires `payout:release`.

## 5. Data protection

- Payout account numbers and IFSC codes are encrypted with AES-256-GCM using `ENCRYPTION_KEY_BASE64`.
- Only masked values are returned by the API.
- Passwords, tokens, account numbers, and webhook secrets are redacted from logs.
- Request bodies are limited to 1 MB.
- Prisma parameterises queries; raw SQL uses tagged templates with bound values.
- Database backups must be encrypted at rest in production.

## 6. Transport and headers

- Helmet sets HSTS, `X-Content-Type-Options`, `X-Frame-Options`, referrer policy, and a restrictive CSP on the API.
- The web app should run behind TLS with HSTS at the edge.
- Cookies are `Secure` in production.
- CORS is allowlisted, not `*`.

## 7. Rate limiting and abuse

- Global API limit: 180 requests/minute/IP in the pilot.
- Auth login has a stricter limiter.
- Withdrawals: one active request per creator.
- Submission creation is rate-limited per creator by the global limiter and by duplicate constraints.
- Production adds per-route limits and a WAF.

## 8. Input validation

- Every request body and query is parsed with Zod at the route boundary.
- Money is parsed from decimal strings to integer paise; floats are rejected.
- URLs are parsed and normalised against an allowlist of platforms.
- Optimistic concurrency uses `expectedVersion`; stale writes return 409.
- Unknown fields are stripped by Zod object schemas.

## 9. Audit and monitoring

- `AuditLog` is append-only and records actor, action, target, before/after, request ID, and timestamp.
- Financial actions always write an audit row in the same transaction as the journal.
- Production sends errors to Sentry and structured logs to CloudWatch.
- Alerts: webhook signature failures, unbalanced ledger, withdrawal failure rate, outbox dead letters, 5xx rate.

## 10. Secrets

- No secrets in the repository. `.env` is local-only and git-ignored.
- Production secrets live in AWS Secrets Manager and are injected at deploy time.
- Rotating `JWT_*` and `CSRF_SECRET` invalidates sessions; plan a maintenance window.
- `ENCRYPTION_KEY_BASE64` rotation requires a re-encryption migration; do not rotate casually.

## 11. Dependency and supply chain

- pnpm lockfile committed; CI uses `--frozen-lockfile`.
- Dependabot or Renovate for updates.
- `pnpm audit` in CI; high/critical findings block release.
- Builds run in a clean container with pinned Node 22.

## 12. Incident response

1. Triage severity and affected accounts.
2. Freeze payouts with the `SANDBOX_WITHDRAWALS` / live payout flag.
3. Preserve audit logs and request IDs.
4. Rotate exposed secrets.
5. Reconcile ledger against provider statements.
6. Publish a post-mortem with corrective actions.

## 13. Known gaps

- Email verification and password reset are not wired to SES in the pilot.
- 2FA for admins is specified but not implemented.
- No WAF or bot detection locally.
- No independent penetration test yet.
- CSP for the web app is not finalised; Next.js inline scripts need a nonce strategy.
