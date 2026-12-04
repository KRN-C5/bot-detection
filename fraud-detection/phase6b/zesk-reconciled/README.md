# CLIPX

Creator rewards marketplace for the Indian market. Brands fund campaigns, creators publish short-form video, CLIPX verifies the work, calculates rewards, and settles payouts through a double-entry ledger.

Parent company: LIMAT.

## Status

Milestone A, sandbox-money pilot. The vertical slice runs locally: public marketplace, creator workspace, brand workspace, admin console, manual verification, CPM settlement, wallet, sandbox withdrawal, outbox worker, and automated tests. No live money moves. See `docs/FEATURE_MATRIX.md` for per-feature state and `docs/DEVELOPMENT_PROGRESS.md` for the current phase.

## Stack

- Next.js App Router, React 19, strict TypeScript, Tailwind 4, Radix primitives, Lucide, TanStack Query, React Hook Form, Zod, Recharts
- Node.js, Express, Zod contracts, OpenAPI 3.1
- PostgreSQL, Prisma, Redis and BullMQ in the production topology; the pilot worker uses the transactional outbox
- Razorpay Orders and Checkout, Razorpay Route, RazorpayX, sandbox adapter
- S3 and CloudFront, SES
- Vitest, Supertest, Storybook; Playwright and k6 planned

## Layout

```
apps/web        Next.js application
apps/api        Express REST API at /api/v1
apps/worker     Outbox dispatcher and schedulers
packages/*      Shared config, contracts, auth, money, ledger, rewards, integrations
docs/           Product, design, architecture, finance, security, operations
tests/          Unit, financial, integration
```

## Local setup

```bash
pnpm install
pnpm db:local        # terminal 1, embedded PostgreSQL on :5432
pnpm db:deploy
pnpm db:seed
pnpm dev:api         # terminal 2, :4000
pnpm dev:worker      # terminal 3, health on :4100
pnpm dev:web         # terminal 4, :3000
```

Open `http://localhost:3000`.

Demo accounts, password `Demo#12345`:

| Role | Email |
|---|---|
| Creator | `creator1@clipx.test` |
| Brand | `brand@clipx.test` |
| Platform admin | `admin@clipx.test` |
| Finance admin | `finance@clipx.test` |

Demo data is labelled “Demo” in the UI. Seed balances are sandbox money.

## Tests

```bash
pnpm test              # 53 tests: unit, financial, integration
pnpm test:unit         # pure functions
pnpm test:financial    # ledger integrity against PostgreSQL
pnpm test:integration  # HTTP API, sessions, idempotency, maker-checker
```

## Storybook

```bash
pnpm --filter @clipx/web storybook        # :6006
pnpm --filter @clipx/web build-storybook
```

Stories cover primitives, submission states, money rendering, and design tokens.

## Money rules

1. All amounts are integer paise, stored as `BIGINT`.
2. Only `financial-engine` writes ledger entries.
3. Every journal balances before insert.
4. Posted entries are immutable. Corrections are compensating journals.
5. No live payment path activates without `ALLOW_LIVE_PAYMENTS=1`, production environment, and a passing preflight.

## Documentation

| Doc | Purpose |
|---|---|
| `docs/PRODUCT_REQUIREMENTS.md` | Problem, personas, scope, targets |
| `docs/REFERENCE_ANALYSIS.md` | Evidence from the reference platform, with limits stated |
| `docs/FEATURE_MATRIX.md` | Feature IDs, phases, acceptance, status |
| `docs/DESIGN_SYSTEM.md` | Tokens, type, spacing, components, accessibility |
| `docs/ARCHITECTURE.md` | Runtime, boundaries, jobs, failure modes |
| `docs/DATABASE_SCHEMA.md` | Tables, constraints, indexes |
| `docs/API_DESIGN.md` | Conventions, envelopes, errors, pagination |
| `docs/OPENAPI.yaml` | Implemented API contract |
| `docs/FINANCIAL_LEDGER.md` | Accounts, journals, invariants |
| `docs/PAYMENT_FLOWS.md` | Funding, settlement, payout, refund, reconciliation |
| `docs/BUSINESS_RULES.md` | Eligibility, pricing, review, payout rules |
| `docs/STATE_MACHINES.md` | Campaign, submission, withdrawal, fraud states |
| `docs/PERMISSIONS_MATRIX.md` | Roles and permissions |
| `docs/SECURITY.md` | Threat model and controls |
| `docs/FRAUD_DETECTION.md` | Signals, holds, cases |
| `docs/TEST_PLAN.md` | Test layers, coverage, acceptance scenario |
| `docs/SITEMAP.md` | Routes and navigation |
| `docs/USER_FLOWS.md` | Creator, brand, admin journeys |
| `docs/DEPLOYMENT.md` | Environments, migrations, release, rollback |
| `docs/COMPLIANCE_CHECKLIST.md` | India legal and payment checklist |
| `docs/DECISIONS.md` | ADRs |
| `docs/DEVELOPMENT_PROGRESS.md` | Current phase and open work |

## License

Proprietary. Copyright LIMAT.
