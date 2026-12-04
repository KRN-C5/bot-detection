---
status: active
verified_against: vitest.config.ts, tests/unit, tests/financial, tests/integration
owner: qa
---

# Test Plan

## 1. Principle

A feature is tested at the layer where its risk lives. Money maths is unit-tested without a database. Ledger invariants are tested against real PostgreSQL. Authorization and idempotency are tested through HTTP with real sessions. UI flows are tested manually in the pilot and scheduled for Playwright in phase B.

## 2. Commands

```bash
pnpm test              # all suites
pnpm test:unit         # pure functions, no database
pnpm test:financial    # ledger integrity against the local database
pnpm test:integration  # HTTP API with real sessions and persistence
```

The integration and financial suites expect the embedded PostgreSQL instance and seeded demo data.

## 3. Current suites

### Unit

`tests/unit/money.test.ts` — 23 tests.

- Rupee parsing: whole, one decimal, two decimals, rejects three decimals, negatives, leading zeroes, junk.
- Formatting: Indian digit grouping, paise padding, negatives.
- Basis points: flooring, bounds.
- CPM gross: rounding down.
- Caps: null, under, over.
- Largest remainder: exact sum, tie-breaking, zero weights.
- Sum helper: empty and mixed values.

`tests/unit/cpm.test.ts` — 10 tests.

- 25,000 views at ₹75 / 1K → ₹1,875 gross, ₹93.75 fee, ₹1,781.25 net.
- Below minimum eligible views → zero.
- Per-submission cap.
- Incremental payment from a later snapshot.
- Campaign budget ceiling.
- Creator cap ceiling.
- Fractional paise floors.
- Already-capped submission → zero.
- Rule parsing accepts valid CPM rules and rejects negative rates.

### Financial

`tests/financial/ledger-integrity.test.ts` — 7 tests against PostgreSQL.

- Global debit/credit imbalance is zero.
- Every journal has at least two positive entries and nets to zero.
- Every balance projection equals the sum of its posted entries.
- Journal idempotency keys are unique.
- Every reward allocation links to a posted journal.
- No creator available balance is negative.
- Each closed payout round has exactly one settlement journal per creator.

### Integration

`tests/integration/auth.test.ts` — 6 tests.

- Wrong password returns a generic 401.
- Login issues cookies, session user, and CSRF token; `/me` works.
- State-changing request without CSRF is rejected.
- Creator is denied the admin console.
- Unauthenticated wallet request is rejected.
- Refresh rotates the token; logout revokes the session.

`tests/integration/withdrawal-idempotency.test.ts` — 2 tests.

- Same `Idempotency-Key` returns the same withdrawal and debits once.
- Withdrawal above available balance is rejected.

`tests/integration/maker-checker.test.ts` — 3 tests.

- The operator who posted a payout round cannot release it (`MAKER_CHECKER_REQUIRED`).
- A finance operator with `payout:release` can release it.
- A creator is denied.

`tests/integration/settlement-idempotency.test.ts` — 2 tests.

- Settling twice returns the same round with no new allocations or journals.
- A creator cannot settle a campaign.

Total: 53 automated tests.

## 4. Acceptance scenario (manual, executed)

1. Creator signs in and joins an active campaign with the frozen rule version.
2. Creator submits a canonical YouTube URL.
3. The outbox worker claims `submission.verification_required`.
4. Admin records manual verification with evidence URL and observed views.
5. Brand approves the submission.
6. Admin calculates settlement; gross and net are shown.
7. Admin releases the payout round.
8. Creator wallet moves from pending to available.
9. Creator adds a payout account and withdraws ₹1,000.
10. Replaying the withdrawal request does not debit again.
11. Admin ledger view shows balanced journals.

Expected figures from the executed run: 25,000 views at ₹75 / 1K → ₹1,875 gross, ₹93.75 creator fee, ₹1,781.25 net. Wallet available after release and before withdrawal: ₹9,381.25; after the ₹1,000 withdrawal: ₹8,381.25. The withdrawal replay returned the same withdrawal ID and did not debit again.

## 5. Coverage matrix

| Risk | Layer | Covered |
|---|---|---|
| Rupee/paise conversion | Unit | Yes |
| CPM rounding and caps | Unit | Yes |
| Journal balance | Financial | Yes |
| Projection drift | Financial | Yes |
| Duplicate journals | Financial + integration | Yes |
| Session issuance and CSRF | Integration | Yes |
| Role denial | Integration | Yes |
| Withdrawal replay | Integration | Yes |
| Settlement replay | Integration | Yes |
| Maker-checker on release | Integration | Yes |
| Worker outbox dispatch | Manual + worker logs | Partial |
| Webhook signature | Not yet automated | No |
| UI rendering and forms | Manual | Partial |
| Accessibility | Manual checklist | Partial |
| Load and concurrency | Not yet | No |

## 6. Not yet automated

- Razorpay webhook signature and replay (needs a fixture and a signed payload).
- Outbox retry and dead-letter transitions.
- Playwright journeys for creator, brand, and admin.
- Visual regression and Storybook interaction tests.
- k6 load test for discover and wallet reads.
- Concurrency test for two simultaneous withdrawals.

## 7. CI plan

```yaml
services:
  postgres:16
steps:
  - pnpm install --frozen-lockfile
  - pnpm typecheck
  - pnpm test:unit
  - pnpm db:deploy
  - pnpm db:seed
  - pnpm test:financial
  - pnpm test:integration
  - pnpm build
```

The local pilot substitutes embedded PostgreSQL because Docker is unavailable. CI uses a service container.

## 8. Test data rules

- Demo data is labelled and never mixed with real money.
- Integration tests create unique payout accounts and idempotency keys per run.
- Tests must not delete journals; they assert invariants instead.
- A failing financial test blocks release regardless of UI status.
