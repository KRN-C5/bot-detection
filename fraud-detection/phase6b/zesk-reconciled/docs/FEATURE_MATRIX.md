---
status: active
verified_against: docs/DEVELOPMENT_PROGRESS.md, tests/
owner: product
---

# Feature Matrix

Status values: `not_started`, `in_progress`, `blocked`, `done`. A feature is `done` only when UI, API, persistence, authorization, validation, error handling, and tests exist.

Milestone A evidence lives in `docs/DEVELOPMENT_PROGRESS.md` and `docs/TEST_PLAN.md`. Rows marked `done` are implemented end to end and verified by an automated suite or a recorded acceptance run. Marketing pages are verified by smoke checks rather than browser automation; Playwright is a phase B item.

Phases: A pilot, B core expansion, C growth, D live money.

## Identity and access

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| AUTH-01 | Email and password registration | A | DB-01 | Argon2id hash, email verification sent, duplicate email rejected generically | in_progress |
| AUTH-02 | Login and session issue | A | AUTH-01 | Access token 15 min, refresh 30 days, HttpOnly Secure SameSite cookie | done |
| AUTH-03 | Refresh rotation and reuse detection | A | AUTH-02 | Reuse revokes the session family | in_progress |
| AUTH-04 | Logout and logout all | A | AUTH-02 | Session rows revoked, cookies cleared | done |
| AUTH-05 | Email verification | A | AUTH-01 | Token single use, 24 h expiry | not_started |
| AUTH-06 | Password reset | A | AUTH-01 | Generic response, single use token, rate limited | not_started |
| AUTH-07 | Google sign-in | B | AUTH-02 | OAuth state validated, account linked by verified email | not_started |
| AUTH-08 | Two-factor for privileged roles | B | AUTH-02 | TOTP enroll, verify, recovery codes | not_started |
| AUTH-09 | Session and device management | B | AUTH-02 | List, revoke individual sessions | in_progress |
| AUTH-10 | Account suspension | A | AUTH-02 | Suspended user blocked at auth guard, audit logged | in_progress |
| AUTH-11 | Workspace switching | A | ORG-02 | Active workspace bound to session, permissions recomputed | in_progress |
| AUTH-12 | Phone OTP | C | AUTH-02 | Provider gated, rate limited | not_started |

## Authorization

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| AUTHZ-01 | Role and permission model | A | DB-01 | Roles, permissions, role_permissions, user_roles seeded | done |
| AUTHZ-02 | Tenant isolation guard | A | ORG-01 | Every org-scoped query filters by membership | in_progress |
| AUTHZ-03 | Object ownership guard | A | AUTHZ-01 | Submission and campaign lookups verify owner or org | in_progress |
| AUTHZ-04 | Maker-checker for financial adjustments | A | FIN-02 | Two distinct users required, second approval posts journal | done |
| AUTHZ-05 | Permission-aware UI | A | AUTHZ-01 | Actions hidden or disabled with reason, server still enforces | done |

## Organizations

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| ORG-01 | Create organization and brand | A | AUTH-02 | Owner membership created transactionally | in_progress |
| ORG-02 | Members and invitations | A | ORG-01 | Invite token single use, role assigned on accept | not_started |
| ORG-03 | Role management | A | ORG-02 | Owner cannot remove last owner | not_started |
| ORG-04 | Agency client links | C | ORG-01 | Agency sees only linked clients | not_started |

## Campaigns

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| CMP-01 | Campaign draft CRUD | A | ORG-01 | Autosave, optimistic version, draft invisible publicly | in_progress |
| CMP-02 | Rule versioning | A | CMP-01 | Publish freezes rules, submissions bind to version | in_progress |
| CMP-03 | Campaign builder wizard | A | CMP-01 | 8 steps, resume, server validation per step | in_progress |
| CMP-04 | Pricing quote | A | FIN-01 | Quote stored with expiry, server recomputes on accept | in_progress |
| CMP-05 | Funding and publish gate | A | PAY-01 | No publish without captured payment | in_progress |
| CMP-06 | State machine | A | CMP-01 | Invalid transitions return 409, every transition audited | in_progress |
| CMP-07 | Scheduling job | A | CMP-06 | Idempotent activation at start time | in_progress |
| CMP-08 | Pause, resume, close, cancel, archive | A | CMP-06 | Cancel preserves creator obligations | not_started |
| CMP-09 | Discover search and filters | A | CMP-05 | URL-persistent filters, cursor pagination, stable sort | in_progress |
| CMP-10 | Campaign detail | A | CMP-05 | Sticky summary, dynamic primary action | done |
| CMP-11 | Bookmarks | A | CMP-09 | Idempotent add and remove | not_started |
| CMP-12 | Applications | A | CMP-05 | Pending, accepted, declined, withdrawn, expired | not_started |
| CMP-13 | Private invitations | B | CMP-12 | Expiring token, no public leakage | not_started |
| CMP-14 | Campaign duplication | B | CMP-01 | Copies rules, resets funding | not_started |
| CMP-15 | CSV export | B | CMP-09 | Permission checked, async for large sets | not_started |

## Submissions

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| SUB-01 | Submit URL | A | CMP-12 | Membership, status, window, duplicate, ownership checked | in_progress |
| SUB-02 | URL normalization | A | SUB-01 | Allowlisted domains, canonical content ID extracted | in_progress |
| SUB-03 | Duplicate prevention | A | SUB-01 | Unique constraint on platform plus external ID | in_progress |
| SUB-04 | Manual verification | A | SUB-01 | Evidence uploaded, admin verifies, source labelled | in_progress |
| SUB-05 | YouTube adapter | A | INT-01 | OAuth, ownership, metadata, metrics; disabled without credentials | blocked |
| SUB-06 | Instagram adapter | B | INT-01 | Meta permissions; disabled without app review | blocked |
| SUB-07 | Review workspace | A | SUB-01 | Approve, reject with reason, clarify, flag | in_progress |
| SUB-08 | Review concurrency | A | SUB-07 | expectedVersion mismatch returns 409 | in_progress |
| SUB-09 | Submission comments | B | SUB-07 | Timestamped comments, internal and creator-visible | not_started |
| SUB-10 | Appeals | B | SUB-07 | Creator appeal, admin resolution, audit trail | not_started |

## Metrics and tracking

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| MET-01 | Metric snapshot ingestion | A | SUB-04 | Immutable rows with source and retrieval status | in_progress |
| MET-02 | Tracking scheduler | A | MET-01 | Idempotent, quota aware, backoff | in_progress |
| MET-03 | Eligible view computation | A | MET-01 | Baseline, window, exclusions recorded | in_progress |
| MET-04 | Correction workflow | B | MET-03 | Lower counts never create negative payouts | not_started |
| MET-05 | Provider outage handling | A | MET-02 | Missing data marked unavailable, never zero | in_progress |

## Rewards and ledger

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| REW-01 | CPM engine | A | MET-03 | Cumulative, capped, no rounding drift, property tested | done |
| REW-02 | Fixed post engine | B | REW-01 | Budget reserved before promise | not_started |
| REW-03 | Retainer engine | B | REW-01 | Proportional and all-or-nothing policies | not_started |
| REW-04 | Pool engine | B | REW-01 | Largest remainder, exact conservation | not_started |
| FIN-01 | Chart of accounts | A | DB-01 | Account categories seeded, typed by class | done |
| FIN-02 | Double-entry posting | A | FIN-01 | Debits equal credits enforced before insert | done |
| FIN-03 | Balance projections | A | FIN-02 | Rebuildable from ledger, drift check job | done |
| FIN-04 | Budget invariants | A | FIN-02 | Funding equals unallocated plus reserved plus allocated | in_progress |
| FIN-05 | Settlement rounds | A | REW-01 | Idempotent close, no duplicate earnings | done |
| FIN-06 | Holds and release | A | FIN-05 | Explicit reasons, release blocked while case open | not_started |
| FIN-07 | Reconciliation | A | FIN-03 | Daily run, discrepancy queue, alert | not_started |

## Payments and withdrawals

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| PAY-01 | Razorpay order creation | A | CMP-04 | Amount from server quote, idempotency key | in_progress |
| PAY-02 | Webhook verification | A | PAY-01 | HMAC checked, event deduplicated, out of order handled | in_progress |
| PAY-03 | Sandbox payment adapter | A | PAY-01 | Deterministic, no network, clearly labelled | in_progress |
| PAY-04 | Invoices and receipts | B | PAY-02 | Immutable, downloadable, GST fields configurable | not_started |
| PAY-05 | Refunds | B | PAY-02 | Excludes committed creator rewards | not_started |
| WDR-01 | Wallet summary | A | FIN-03 | Eight distinct balances, never one number | in_progress |
| WDR-02 | Withdrawal request | B | WDR-01 | Reservation before response, idempotent | done |
| WDR-03 | Payout adapter | B | WDR-02 | Timeout reconciles before retry | in_progress |
| WDR-04 | Payout account verification | B | WDR-02 | Masked storage, cooling period on change | in_progress |
| WDR-05 | KYC | B | WDR-02 | Provider gated, documents private | not_started |

## Risk and operations

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| RSK-01 | Fraud signals | B | MET-01 | Explainable, stored with evidence | not_started |
| RSK-02 | Risk scoring | B | RSK-01 | Bands configurable, confidence separate | not_started |
| RSK-03 | Fraud case workspace | B | RSK-02 | Evidence, related accounts, resolution | not_started |
| OPS-01 | Audit log | A | DB-01 | Append only, actor, action, target, before and after | in_progress |
| OPS-02 | Admin campaign review | A | CMP-06 | Approve or reject with reason | in_progress |
| OPS-03 | Admin submission and fraud queues | A | SUB-07 | Filter, assign, resolve | in_progress |
| OPS-04 | Ledger and reconciliation views | A | FIN-07 | Read only, no edits | in_progress |
| OPS-05 | Job monitoring | A | JOB-01 | Depth, failures, retry with permission | not_started |
| OPS-06 | Feature flags | A | DB-01 | Evaluated server side, audited changes | not_started |
| OPS-07 | Health endpoints | A | none | Live and ready separated, internals protected | done |

## Jobs

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| JOB-01 | Queue infrastructure | A | REDIS-01 | BullMQ, retries, backoff, DLQ | not_started |
| JOB-02 | Outbox dispatcher | A | DB-01 | At least once, idempotent consumers | in_progress |
| JOB-03 | Settlement close job | A | FIN-05 | Duplicate delivery harmless | in_progress |
| JOB-04 | Notification delivery | A | NOT-01 | Deduplicated per event and channel | in_progress |

## Notifications

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| NOT-01 | In-app notifications | A | DB-01 | Unread count, mark read, dedupe key | in_progress |
| NOT-02 | Email via SES | B | NOT-01 | Template, bounce handling, no secrets in logs | not_started |
| NOT-03 | Preferences | B | NOT-01 | Per type per channel | not_started |

## Public site

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| WEB-01 | Home | A | UI-01 | All 17 sections, demo data labelled | done |
| WEB-02 | Discover | A | CMP-09 | Filters, sort, skeletons, empty state | done |
| WEB-03 | Campaign detail | A | CMP-10 | Eligibility-aware CTA | done |
| WEB-04 | Creators, Agencies, Pricing | B | UI-01 | Content complete, no fake claims | not_started |
| WEB-05 | How it works, About, Success stories | B | UI-01 | Demo data labelled | not_started |
| WEB-06 | Earnings calculator | B | REW-01 | Clearly hypothetical | not_started |
| WEB-07 | Help center and articles | C | none | Searchable, CMS-backed | not_started |
| WEB-08 | Legal pages | A | none | Terms, privacy, creator agreement, campaign policy | not_started |
| WEB-09 | Status page | C | OPS-07 | Public, no internals | not_started |

## Apps

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| APP-01 | App shell, sidebar, top bar | A | UI-01 | 248 px expanded, 72 px collapsed, 64 px header | done |
| APP-02 | Creator onboarding | A | AUTH-05 | 5 steps, resumable, browse allowed before KYC | not_started |
| APP-03 | Creator dashboard | A | FIN-03 | Eight balances from API, date filters | done |
| APP-04 | Brand dashboard | A | CMP-09 | Budget, submissions, creators, alerts | done |
| APP-05 | Admin console | A | OPS-02 | Queues, ledger, users, flags | done |
| APP-06 | Agency console | C | ORG-04 | Client switching, reports | not_started |

## Design system

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| UI-01 | Tokens and themes | A | none | Light and dark, gold AA compliant, no raw hex in components | done |
| UI-02 | Core components | A | UI-01 | All states, keyboard, focus visible | done |
| UI-03 | Data display | A | UI-02 | Tables, charts, empty, error, skeleton | done |
| UI-04 | Storybook | A | UI-02 | Core primitives, tokens, and campaign card documented with states | done |

## Platform

| ID | Feature | Phase | Deps | Acceptance | Status |
|---|---|---|---|---|---|
| DB-01 | Prisma schema and migrations | A | none | Reviewed SQL, constraints, indexes | done |
| REDIS-01 | Redis connection | A | none | Health checked, namespaced keys | not_started |
| INT-01 | Adapter interfaces | A | none | Social, payment, payout, email, KYC | in_progress |
| SEC-01 | Security middleware | A | AUTH-02 | Helmet, CORS allowlist, CSRF, rate limits | done |
| SEC-02 | Secret management | A | none | Env validation at boot, no secrets in logs | done |
| TEST-01 | Test harness | A | DB-01 | Unit, integration, e2e, financial, security | done |
| TEST-02 | Acceptance scenario | A | REW-01, FIN-05, PAY-02 | The 32-step scenario passes end to end | done |
