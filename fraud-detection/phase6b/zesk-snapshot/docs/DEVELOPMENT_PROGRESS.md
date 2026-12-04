---
status: active
verified_against: tests/, docs/TEST_PLAN.md, running local services
owner: engineering
---

# Development Progress

Updated: 2026-11-30.

## Current phase

Milestone A, sandbox-money pilot. The vertical slice runs locally end to end: public marketplace, creator workspace, brand workspace, admin console, manual verification, CPM settlement, ledger, wallet, sandbox withdrawal, outbox worker, and automated tests. No live money moves.

Milestone B is next: fixed-post, retainer, and pool engines; automated platform verification; campaign editing; notifications UI; Playwright.

## Running locally

| Service | Port | Command | State |
|---|---|---|---|
| Web | 3000 | `pnpm dev:web` | Running, `/api/v1` proxied to the API |
| API | 4000 | `pnpm dev:api` | Running, health live and ready |
| Worker | 4100 | `pnpm dev:worker` | Running, outbox poller and scheduler |
| PostgreSQL | 5432 | `pnpm db:local` | Embedded PostgreSQL, migrations applied |
| Storybook | 6006 | `pnpm --filter @clipx/web storybook` | Configured; static build verified |

Demo password: `Demo#12345`.

| Role | Email |
|---|---|
| Creator | `creator1@clipx.test` |
| Brand | `brand@clipx.test` |
| Platform admin | `admin@clipx.test` |
| Finance admin | `finance@clipx.test` |

Seed leaves the 5AM Club round `POSTED` by the platform admin. The admin console shows “Awaiting second operator”; signing in as the finance admin exposes the release action.

## Done

| Item | Evidence |
|---|---|
| Planning package, 22 documents | `docs/`, including `OPENAPI.yaml` with 44 paths |
| Monorepo and toolchain | pnpm 12.23.0, Node 22+, strict TypeScript, Turbo tasks |
| Shared packages | `config`, `utilities`, `contracts`, `auth`, `database`, `financial-engine`, `reward-engine`, `integrations` |
| Prisma schema and migrations | `20261127025906_init`, `20261127035223_demo_flag`, schema validates |
| Seed data | 6 creators, 8 campaigns, funded budgets, 1 closed round and 1 posted round awaiting finance, queues, flags, one fraud case |
| Authentication | Register, login, refresh rotation, logout, session list, workspace switch, CSRF, RBAC |
| Campaigns | Discover, filters, detail, create, review submission, approve/reject, join, sandbox funding quote and order |
| Submissions | Canonical URL checks, duplicate constraint, manual verification, brand approve/reject with version checks |
| Rewards | CPM pricing with caps, minimum views, budget ceiling, frozen rule versions |
| Ledger | Integer paise, double-entry journals, idempotency keys, projections, funding/allocation/settlement/withdrawal postings |
| Settlement | Maker-checker: poster cannot release; finance holds `payout:release` |
| Wallet | Eight balances, ledger entries, earnings, payout accounts, withdrawal reservation and sandbox payout |
| Admin console | Queues, verification, campaign decisions, settlement, release, ledger inspection, audit trail |
| Worker | 23-queue registry, outbox dispatcher with retry and dead-letter, campaign-end scheduler, health endpoint |
| Web | Home, discover, campaign detail, login, register, creator overview/submissions/wallet, brand dashboard/new/review, admin, 404 |
| Storybook | Primitives, submission states, money, tokens, campaign card; static build succeeds |
| Automated tests | 53 passing: 33 unit, 7 financial, 13 integration |
| Documentation checks | OpenAPI YAML parses; 44 paths and 14 schemas |

## E2E acceptance record

Executed against the local stack with sandbox money. The database was re-seeded afterwards, so identifiers below are historical.

| Step | Result |
|---|---|
| Creator joined `cmp_indie_0001` with the frozen rule version | Membership created |
| Creator submitted `https://youtube.com/shorts/e2eHollowTide01` | `VERIFICATION_REQUIRED` |
| Worker claimed `submission.verification_required` | `claimed=1 processed=1 failed=0` |
| Admin recorded manual verification at 25,000 views | `PENDING_REVIEW`, source `MANUAL` |
| Brand approved | `APPROVED` |
| Admin settled | Gross `187500`, fee `9375`, net `178125`, round `POSTED` |
| Admin released (pre-maker-checker run) | Net `178125` moved to available |
| Creator wallet before withdrawal | Available ₹9,381.25, lifetime ₹9,381.25 |
| Creator withdrew ₹1,000 | Reservation and sandbox payout posted, wallet available ₹8,381.25 |
| Withdrawal replay with the same `Idempotency-Key` | Same withdrawal returned, no second debit |
| Admin ledger view | Every journal balanced |

The maker-checker rule was added after that run and is now covered by `tests/integration/maker-checker.test.ts`.

## Verification commands

```bash
pnpm -r typecheck
pnpm test
pnpm --filter @clipx/web build
pnpm --filter @clipx/web build-storybook
```

Latest results:

- Typecheck: all packages pass.
- Tests: 7 files, 53 tests pass.
- Web production build: succeeds, 13 routes emitted.
- Storybook static build: succeeds.
- Smoke: web `200`, API readiness `200`, worker health `200`; finance session reads the admin dashboard.

## Blocked

| Item | Reason | Owner |
|---|---|---|
| Docker, Testcontainers | Docker not installed and no sudo | user |
| System PostgreSQL and Redis | No Homebrew, no sudo | user |
| YouTube automated verification | No Google OAuth credentials | user |
| Instagram automated verification | No Meta app or app review | user |
| Live Razorpay funding and Route | No entity, KYC, or marketplace approval | user |
| Live RazorpayX payouts | No payout account or product approval | user |
| Screen recording analysis | Recording not supplied | user |
| Frame-level reference observations | Same as above; not claimed in `REFERENCE_ANALYSIS.md` | user |

## Substitutions in effect

| Planned | Actual | Consequence |
|---|---|---|
| Docker Compose PostgreSQL | `embedded-postgres` | Real PostgreSQL 16 on :5432, no root |
| BullMQ on Redis | PostgreSQL transactional outbox | Same job contracts; BullMQ remains the production target |
| Razorpay live | Sandbox payment and payout adapters | Journals post, no network money |
| YouTube and Meta APIs | Manual verification with evidence URL | Loop closes without credentials; automated adapters stay disabled |
| Playwright | Manual browser acceptance | Recorded above; automated journeys are phase B |

## Known gaps

- Email verification and password reset are not wired to SES.
- No 2FA for privileged roles.
- Campaign edit, pause, cancel, and archive are not built.
- Fixed-post, retainer, and pool engines are not implemented.
- Holds, reconciliation, and fraud case workspace are not implemented.
- Notifications have API support but no page.
- No Razorpay webhook signature fixture; the handler is implemented but not automated.
- No load, concurrency, or penetration test.
- Marketing pages are smoke-tested manually, not with browser automation.

## Next

1. Run the final production build and record the result here.
2. Add Playwright journeys for creator, brand, and admin.
3. Implement fixed-post, retainer, and pool engines with ledger tests.
4. Add campaign editing and lifecycle actions.
5. Wire YouTube verification behind credentials and keep manual fallback.
6. Build notification and settings pages.
7. Add reconciliation and holds before any live-money phase.

## Rule

A feature moves to `done` only when UI, API, persistence, authorization, validation, error handling, and test evidence exist. The per-feature state is in `docs/FEATURE_MATRIX.md`.
