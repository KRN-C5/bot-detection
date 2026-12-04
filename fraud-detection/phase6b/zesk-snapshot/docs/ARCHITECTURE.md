---
status: active
verified_against: apps/api/src/app.ts, apps/worker/src/index.ts, packages/database/src/local-db.ts
owner: engineering
---

# Architecture

## 1. Shape

Modular monolith. Three deployables, one database, one Redis.

```
apps/web      Next.js App Router, public site and app shells
apps/api      Express REST API, /api/v1
apps/worker   BullMQ consumers, schedulers, reconciliation
packages/*    Shared domain logic, contracts, adapters, tokens
```

The API owns writes. The worker owns asynchronous work. The web app owns rendering and never computes money.

## 2. Package boundaries

| Package | Responsibility | May import |
|---|---|---|
| `contracts` | Zod schemas, DTO types, error codes, OpenAPI source | zod only |
| `database` | Prisma client, repositories, migrations, seed | contracts |
| `auth` | Password hashing, tokens, sessions, permission checks | contracts, database |
| `financial-engine` | Ledger posting, balances, reconciliation | contracts, database |
| `reward-engine` | CPM, fixed, retainer, pool calculations | contracts, database, financial-engine |
| `fraud-engine` | Signals, scoring, case rules | contracts, database |
| `integrations` | Social, payment, payout, email, KYC adapters | contracts |
| `ui` | Design tokens, primitives, domain components | contracts types only |
| `config` | Env validation, constants, feature flags | none |
| `utilities` | Money math, dates, ids, logging | none |

Forbidden: `ui` importing `database`; `reward-engine` importing `integrations`; any package importing `apps/*`.

`financial-engine` is the only package allowed to insert `ledger_entries`. Enforced by an ESLint rule and a review checklist item.

## 3. Request lifecycle

```
Client
  → CloudFront or Next.js
  → Express
      requestId, structured log
      helmet, cors, rate limit
      cookie parse, CSRF check on mutations
      auth guard, session load
      zod body, query, params
      permission guard
      tenant and ownership guard
      service call inside a transaction when money moves
      idempotency check and store
      audit log and outbox row
  → response envelope
```

Errors flow through one handler. Domain errors carry a code from `contracts/errors.ts`, an HTTP status, and a safe message. Stack traces never reach the client.

## 4. Money path

```
Reward calculation (pure, versioned)
  → allocation row
  → ledger journal (balanced, idempotent)
  → balance projection update in the same transaction
  → outbox event
  → worker consumes, notifies, reconciles
```

Rules:

1. One transaction per financial operation. No external HTTP inside it.
2. `SELECT ... FOR UPDATE` on the campaign budget row and the creator earnings account row.
3. Idempotency key unique per operation scope.
4. Every journal validated for balance before insert.
5. Posted entries are immutable. Corrections are compensating journals.

## 5. Jobs

BullMQ with Redis. Every job payload carries an operation ID and a schema version.

| Queue | Trigger | Idempotency |
|---|---|---|
| `campaign-schedule` | Cron every minute | Campaign ID plus target state |
| `submission-verify` | On submit | Submission ID |
| `metric-sync` | Scheduler per submission | Submission ID plus window |
| `settlement-close` | Cron per campaign | Round ID |
| `hold-release` | Cron every 15 min | Hold ID |
| `reconcile-ledger` | Daily | Date |
| `outbox-dispatch` | Continuous | Event ID |
| `notification-deliver` | On event | Dedupe key |

Retries use exponential backoff with jitter. Financial jobs never retry after an ambiguous provider response; they enqueue a reconciliation job instead.

Dead letter queue per queue, visible in the admin console with a retry action behind a permission.

## 6. Data flow for a submission

1. Creator posts `POST /campaigns/:id/submissions` with a URL.
2. API validates membership, campaign state, window, duplicate, and domain allowlist.
3. API writes `submissions` with `VERIFYING` and an outbox event.
4. Worker resolves the canonical content ID through the adapter, or flags manual verification.
5. Worker writes `submission_validation_results` and `submission_metric_snapshots`.
6. Worker moves the submission to `PENDING_REVIEW` or `VERIFICATION_REQUIRED`.
7. Brand reviews. Approval writes `submission_reviews` and a status history row.
8. Tracking job snapshots metrics on schedule.
9. Settlement job computes rewards, posts journals, sets holds.
10. Hold release job makes earnings available.

## 7. Environments

| Environment | Database | Redis | Providers |
|---|---|---|---|
| development | Local embedded Postgres | Local Redis | Sandbox adapters |
| test | Isolated Postgres schema per suite | Isolated Redis DB | Deterministic fakes |
| staging | Managed Postgres | Managed Redis | Razorpay test mode, YouTube test project |
| production | Managed Postgres, backups | Managed Redis, persistence | Live, gated by flags |

No environment shares credentials, buckets, or webhook endpoints. Staging and development cannot send real payouts: the payout adapter checks `APP_ENV` and refuses live mode outside production.

## 8. Observability

1. Structured JSON logs with `requestId`, `userId`, `workspaceId`, `route`, `latencyMs`, `outcome`.
2. Redaction list: passwords, tokens, cookies, bank numbers, PAN, full names of documents.
3. Metrics: request rate, error rate, p50, p95, p99, queue depth, job failures, provider latency, ledger imbalance count.
4. Alerts: unresolved payment over 10 minutes, stuck payout, reconciliation mismatch, ledger invariant failure, queue backlog over threshold, provider quota above 80%.
5. Sentry for exceptions, with PII scrubbing.
6. `/health/live` returns process liveness. `/health/ready` checks database, Redis, and migrations. Detailed internals require admin auth.

## 9. Deployment

Pilot:

```
Lightsail or EC2, 2 vCPU 4 GB
  Docker Compose or systemd: api, worker, web
  Managed PostgreSQL, automated backups, 7 day retention
  Redis with persistence
  S3 for media, CloudFront for delivery
  Caddy or ALB for TLS
  GitHub Actions: test, build, migrate, deploy
```

Upgrade path: RDS, ElastiCache, ECS Fargate, ALB, autoscaling. The app holds no local state, so the move is configuration, not code.

## 10. Failure modes and responses

| Failure | Behavior |
|---|---|
| Provider timeout on funding | Order stays `PENDING`, reconciliation job polls by reference |
| Provider timeout on payout | Never resubmit. Query by reference first |
| Webhook duplicate | Unique provider event ID, second delivery ignored |
| Webhook out of order | State machine rejects backward transitions, event stored |
| Worker crash mid-job | BullMQ retries, idempotency prevents double posting |
| Database failover | API returns 503, client retries with same idempotency key |
| Redis down | API serves reads, rejects money mutations with 503 |
| Social API quota exhausted | Metrics marked unavailable, tracking backs off |
| Ledger imbalance detected | Money mutations blocked for the affected account, alert raised |

## 11. Capacity plan

| Creators | Submissions per month | Tracking calls per day | Notes |
|---|---|---|---|
| 1,000 | 10,000 | 20,000 | Single API instance, one worker |
| 10,000 | 100,000 | 200,000 | Two workers, read replica, batched provider calls |
| 100,000 | 1,000,000 | 2,000,000 | Sharded queues, provider quota contracts, columnar analytics |
| 1,000,000 | 10,000,000 | 20,000,000 | Dedicated tracking service, data warehouse, provider partnerships |

These are estimates, not measured results. Load testing is required before each step.

## 12. Decisions deferred

1. Whether analytics move to a warehouse at 100k creators.
2. Whether tracking becomes a separate service.
3. Whether Route or a nodal arrangement fits the final fund flow.
4. Whether media previews need a transcoding pipeline.
5. Whether the admin console stays in the same Next.js app.
