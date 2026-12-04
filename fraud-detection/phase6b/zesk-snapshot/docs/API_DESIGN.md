---
status: active
verified_against: apps/api/src/http, apps/api/src/routes, packages/contracts/src
owner: engineering
---

# API Design

Base path: `/api/v1`. Content type: `application/json`. Money as strings. Timestamps ISO 8601 UTC.

## 1. Envelope

Success:

```json
{
  "success": true,
  "data": {},
  "meta": { "requestId": "req_01", "timestamp": "2026-11-27T10:00:00Z" }
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "CAMPAIGN_BUDGET_EXHAUSTED",
    "message": "This campaign has no remaining reward budget.",
    "details": {},
    "requestId": "req_01"
  }
}
```

## 2. Conventions

| Concern | Rule |
|---|---|
| Auth | Bearer access token or HttpOnly refresh cookie. Mutations from cookies require CSRF token |
| Versioning | Path version. Breaking change means `/api/v2` |
| Pagination | Cursor: `?limit=24&cursor=<opaque>`. Stable sort with a unique tiebreaker |
| Filtering | Explicit query params, validated by Zod. Unknown params rejected |
| Sorting | `sort=recommended\|newest\|budget\|rate\|ending` |
| Idempotency | `Idempotency-Key` required on money mutations. Same key and same body returns the stored response. Same key with a different body returns `409 IDEMPOTENCY_CONFLICT` |
| Concurrency | `expectedVersion` on mutations that change state |
| Rate limits | Per IP and per user. Auth 10/min, OTP 3/min, submissions 20/hour, default 120/min |
| Errors | Domain code, safe message, no stack traces |
| Casing | `camelCase` in JSON, `snake_case` in the database |

## 3. Status codes

200 read or update, 201 created, 202 accepted async, 204 no body, 400 malformed, 401 unauthenticated, 403 forbidden, 404 not found or hidden, 409 conflict, 422 business rule, 429 rate limited, 500 unexpected, 503 unavailable.

## 4. Error codes

```
AUTH_REQUIRED
INVALID_CREDENTIALS
PERMISSION_DENIED
ACCOUNT_SUSPENDED
ORGANIZATION_ACCESS_DENIED
EMAIL_NOT_VERIFIED
CSRF_INVALID

CAMPAIGN_NOT_ACTIVE
CAMPAIGN_NOT_FUNDED
CAMPAIGN_BUDGET_EXHAUSTED
CAMPAIGN_VERSION_CONFLICT
INVALID_CAMPAIGN_TRANSITION
ALREADY_JOINED
APPLICATION_REQUIRED
CREATOR_NOT_ELIGIBLE

UNSUPPORTED_PLATFORM
INVALID_CONTENT_URL
SOCIAL_ACCOUNT_NOT_CONNECTED
SOCIAL_OWNERSHIP_MISMATCH
SOCIAL_METRICS_UNAVAILABLE
SUBMISSION_WINDOW_EXPIRED
DUPLICATE_SUBMISSION
INVALID_SUBMISSION_TRANSITION
REJECTION_REASON_REQUIRED

INSUFFICIENT_AVAILABLE_BALANCE
KYC_REQUIRED
PAYOUT_ACCOUNT_UNVERIFIED
PAYOUT_ON_HOLD
WITHDRAWAL_ALREADY_PROCESSED
PAYMENT_AMOUNT_MISMATCH
INVALID_WEBHOOK_SIGNATURE
IDEMPOTENCY_CONFLICT
PROVIDER_UNAVAILABLE
LIVE_PAYMENTS_DISABLED

VALIDATION_FAILED
RATE_LIMITED
INTERNAL_ERROR
```

## 5. Auth

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | none | Email, password, name. Generic response |
| POST | `/auth/login` | none | Rate limited, generic error |
| POST | `/auth/refresh` | cookie | Rotates, detects reuse |
| POST | `/auth/logout` | session | Revokes current session |
| POST | `/auth/logout-all` | session | Revokes family |
| POST | `/auth/email/verification/request` | session | Rate limited |
| POST | `/auth/email/verification/confirm` | none | Single use token |
| POST | `/auth/password/forgot` | none | Always 200 |
| POST | `/auth/password/reset` | none | Single use token |
| GET | `/auth/google/start` | none | State plus PKCE |
| GET | `/auth/google/callback` | none | Validates state |
| POST | `/auth/2fa/setup` | session | Returns secret and QR |
| POST | `/auth/2fa/verify` | session | Enables |
| GET | `/auth/sessions` | session | Own sessions |
| DELETE | `/auth/sessions/:id` | session | Own session only |
| GET | `/me` | session | User, memberships, active workspace |
| PATCH | `/me` | session | Profile fields |
| GET | `/me/permissions` | session | Effective permissions in active workspace |
| GET | `/me/workspaces` | session | Memberships |
| POST | `/me/workspaces/switch` | session | Recomputes permissions |

## 6. Creator

| Method | Path | Permission |
|---|---|---|
| GET, PATCH | `/creators/me` | `creator:self` |
| GET | `/creators/me/dashboard` | `creator:self` |
| GET | `/creators/me/earnings` | `creator:self` |
| GET | `/creators/me/campaigns` | `creator:self` |
| GET | `/creators/me/submissions` | `creator:self` |
| GET, POST | `/creators/me/bookmarks` | `creator:self` |
| DELETE | `/creators/me/bookmarks/:campaignId` | `creator:self` |
| GET | `/creators/:id/public-profile` | public, privacy filtered |
| GET, POST | `/creators/me/payout-accounts` | `creator:self` |
| POST | `/creators/me/payout-accounts/:id/set-default` | `creator:self` |
| GET, POST | `/creators/me/kyc` | `creator:self` |

## 7. Social

| Method | Path | Permission |
|---|---|---|
| GET | `/social-accounts` | `social:read` |
| POST | `/social-accounts/:platform/connect` | `social:connect` |
| GET | `/social-accounts/:platform/callback` | none, state validated |
| POST | `/social-accounts/:id/sync` | `social:connect` |
| DELETE | `/social-accounts/:id` | `social:connect` |
| POST | `/content/resolve` | `submission:create` |
| POST | `/content/verify-ownership` | `submission:create` |
| POST | `/content/estimate` | `submission:create` |

`/content/estimate` returns `hypothetical: true` and never claims allocated earnings.

## 8. Campaigns

| Method | Path | Permission |
|---|---|---|
| GET | `/campaigns` | public |
| GET | `/campaigns/:id` | public for public campaigns |
| GET | `/campaigns/by-slug/:slug` | public |
| POST | `/campaigns` | `campaign:create` |
| PATCH | `/campaigns/:id` | `campaign:update` and owner |
| DELETE | `/campaigns/:id` | `campaign:delete`, drafts only |
| POST | `/campaigns/:id/submit-for-review` | `campaign:update` |
| POST | `/campaigns/:id/publish` | `campaign:update` plus funded |
| POST | `/campaigns/:id/schedule` | `campaign:update` |
| POST | `/campaigns/:id/pause` | `campaign:update` |
| POST | `/campaigns/:id/resume` | `campaign:update` |
| POST | `/campaigns/:id/close-submissions` | `campaign:update` |
| POST | `/campaigns/:id/cancel` | `campaign:update` |
| POST | `/campaigns/:id/archive` | `campaign:update` |
| GET | `/campaigns/:id/rules` | owner or public summary |
| GET | `/campaigns/:id/rule-versions` | `campaign:read` |
| GET, POST | `/campaigns/:id/assets` | `campaign:update` |
| GET | `/campaigns/:id/analytics` | `analytics:read` |
| GET | `/campaigns/:id/budget` | `finance:read` |
| GET | `/campaigns/:id/creators` | `campaign:read` |
| POST | `/campaigns/:id/funding/quote` | `finance:write` |
| POST | `/campaigns/:id/funding/order` | `finance:write` |
| POST | `/campaigns/:id/join` | `campaign:join` |
| POST | `/campaigns/:id/leave` | `campaign:join` |
| GET | `/campaigns/:id/membership` | `campaign:join` |

Discovery query example:

```
GET /api/v1/campaigns?search=gaming&platform=YOUTUBE&rewardModel=CPM
  &contentType=CLIPPING&minBudgetMinor=500000&sort=newest&limit=24
```

## 9. Applications and submissions

| Method | Path | Permission |
|---|---|---|
| POST | `/campaigns/:id/applications` | `campaign:join` |
| GET | `/campaigns/:id/applications` | `campaign:read` |
| POST | `/applications/:id/accept` | `application:decide` |
| POST | `/applications/:id/decline` | `application:decide` |
| POST | `/applications/:id/withdraw` | `campaign:join` |
| POST | `/campaigns/:id/submissions` | `submission:create` |
| GET | `/campaigns/:id/submissions` | `submission:read` |
| GET | `/submissions/:id` | owner, brand member, or admin |
| POST | `/submissions/:id/approve` | `submission:review` |
| POST | `/submissions/:id/reject` | `submission:review`, reason required |
| POST | `/submissions/:id/request-clarification` | `submission:review` |
| GET | `/submissions/:id/metrics` | `submission:read` |
| GET | `/submissions/:id/reviews` | `submission:read` |
| GET | `/submissions/:id/earnings` | `submission:read` |
| POST | `/submissions/:id/appeals` | `submission:create` |

Submission request:

```json
{
  "url": "https://www.youtube.com/shorts/EXAMPLE",
  "socialAccountId": "soc_001",
  "acceptedRuleVersionId": "crv_003"
}
```

The creator identity comes from the session. A client-supplied creator ID is ignored.

## 10. Payments, wallet, withdrawals

| Method | Path | Permission |
|---|---|---|
| GET | `/payments/:id` | `finance:read` |
| GET | `/organizations/:id/payments` | `finance:read` |
| GET | `/organizations/:id/invoices` | `finance:read` |
| GET | `/wallet` | `wallet:self` |
| GET | `/wallet/transactions` | `wallet:self` |
| GET | `/wallet/holds` | `wallet:self` |
| POST | `/withdrawals/quote` | `wallet:self` |
| POST | `/withdrawals` | `wallet:self` plus idempotency key |
| GET | `/withdrawals` | `wallet:self` |
| POST | `/withdrawals/:id/cancel` | `wallet:self` |
| POST | `/webhooks/razorpay/payments` | signature only |
| POST | `/webhooks/razorpay/payouts` | signature only |

## 11. Admin

All admin routes require a platform role and write an `audit_logs` row with a reason.

```
GET  /admin/dashboard
GET  /admin/users
POST /admin/users/:id/suspend
GET  /admin/campaigns
POST /admin/campaigns/:id/approve
POST /admin/campaigns/:id/reject
GET  /admin/fraud-cases
POST /admin/fraud-cases/:id/resolve
GET  /admin/payout-holds
POST /admin/payout-holds/:id/release
GET  /admin/withdrawals
POST /admin/withdrawals/:id/approve
GET  /admin/ledger/accounts
GET  /admin/ledger/transactions
POST /admin/ledger/adjustment-requests
POST /admin/ledger/adjustment-requests/:id/approve
GET  /admin/reconciliation
POST /admin/reconciliation/run
GET  /admin/audit-logs
GET  /admin/jobs
POST /admin/jobs/:id/retry
GET  /admin/settings
PATCH /admin/settings
GET  /admin/feature-flags
PATCH /admin/feature-flags/:id
```

## 12. Health

```
GET /health/live    process alive, no dependencies
GET /health/ready   database, redis, migration state
GET /health/detail  admin only, queue depth, provider status
```

## 13. OpenAPI

`docs/OPENAPI.yaml` is generated from the Zod schemas in `packages/contracts`. Generated output is committed. CI fails when the committed file differs from the generated one.
