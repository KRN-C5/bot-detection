---
status: active
verified_against: package.json, .env.example, apps/api/src/index.ts, apps/worker/src/index.ts, apps/web/next.config.ts
owner: platform
---

# Deployment

## 1. Topology

| Component | Local pilot | Production target |
|---|---|---|
| Web | `next dev` on :3000 | Next.js on Vercel or ECS behind CloudFront |
| API | Express on :4000 | ECS Fargate service behind ALB, 2+ tasks |
| Worker | tsx process on :4100 | ECS Fargate service, 2+ tasks, no public ingress |
| Database | embedded PostgreSQL on :5432 | RDS PostgreSQL 16, Multi-AZ, encrypted |
| Queue | Postgres outbox table | BullMQ on ElastiCache Redis |
| Object storage | none | S3 private and public buckets, CloudFront |
| Email | none | SES |
| Secrets | `.env` | AWS Secrets Manager |
| Observability | console logs | CloudWatch + Sentry |

## 2. Local run

```bash
pnpm install
pnpm db:local        # terminal 1, embedded PostgreSQL
pnpm db:deploy
pnpm db:seed
pnpm dev:api         # terminal 2
pnpm dev:worker      # terminal 3
pnpm dev:web         # terminal 4
```

Open `http://localhost:3000`. Demo accounts use password `Demo#12345`.

The web app rewrites `/api/v1/*` to `API_INTERNAL_URL` (default `http://127.0.0.1:4000`). Cookies are same-origin from the browser’s perspective.

## 3. Environment

Required:

- `DATABASE_URL`
- `REDIS_URL` (documented; the pilot worker uses the outbox driver)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` (32+ chars)
- `ENCRYPTION_KEY_BASE64` (32 bytes)
- `APP_URL`, `API_URL`

Payment and integration keys are optional in development and required in production only when the corresponding feature is enabled.

Guards:

- `RAZORPAY_MODE=live` requires `ALLOW_LIVE_PAYMENTS=1` and `APP_ENV=production`.
- `ALLOW_LIVE_PAYMENTS=1` is rejected outside production.
- Production requires `COOKIE_SECURE=1` and Razorpay keys.
- Invalid environment fails fast at boot.

## 4. Database migrations

```bash
pnpm db:generate
pnpm db:migrate      # development
pnpm db:deploy       # CI and production
```

Rules:

- Migrations are forward-only in production.
- Every migration is reviewed for locks and backfills.
- Destructive changes use expand/contract across two releases.
- Financial tables are never truncated in production.
- Seed scripts are idempotent and refuse to run when `APP_ENV=production`.

## 5. Worker

The pilot worker:

- Polls `outbox_events` every 2.5 seconds with `FOR UPDATE SKIP LOCKED`.
- Retries up to six attempts with backoff metadata.
- Moves exhausted jobs to a dead-letter state.
- Runs a scheduler for ended campaigns.
- Exposes `/health/live` on :4100.

Production worker:

- BullMQ queues, one consumer group per queue family.
- Concurrency set per queue.
- Graceful shutdown waits for in-flight jobs.
- Dead-letter queue monitored with an alarm.
- No HTTP ingress except health.

## 6. Build and release

```bash
pnpm typecheck
pnpm test
pnpm build
```

Pipeline:

1. Install with `--frozen-lockfile`.
2. Typecheck all packages.
3. Run unit, financial, and integration tests against a Postgres service.
4. Build web, API, and worker images.
5. Scan images for vulnerabilities.
6. Push to ECR with an immutable tag.
7. Deploy API, then worker, then web.
8. Run smoke tests: health, login, public campaigns, wallet read.
9. Watch error rate and queue depth for 15 minutes.

## 7. Rollback

- Deploy the previous immutable image tag.
- Do not roll back a migration that has already written financial data; write a corrective migration instead.
- If a payout path is suspect, disable the payout feature flag first.
- Preserve audit logs and request IDs during rollback.

## 8. Backups and recovery

- RDS automated backups, 7-day retention minimum, 35 days for production.
- Point-in-time recovery tested quarterly.
- Nightly logical dump to S3 with encryption.
- Restore drill: rebuild a staging database and verify ledger balance.
- Redis is not a source of truth; losing it delays jobs, not money.

## 9. Observability

- Structured JSON logs with request ID, user ID, route, status, latency.
- Sentry for API and web exceptions.
- CloudWatch alarms: 5xx rate, p95 latency, DB connections, queue depth, dead letters, webhook failures.
- Financial alarms: unbalanced ledger, negative available balance, withdrawal failure spike.
- Dashboards: funding, settlement, payout, reconciliation.

## 10. Scaling notes

- API is stateless; scale horizontally.
- Webhook handlers must remain idempotent under concurrency.
- Settlement uses a row lock on the campaign budget; one settlement per campaign at a time.
- Read replicas may serve discover and public profiles, never wallet balances.
- CDN caches public campaign pages with a short TTL and purge on publish.

## 11. Go-live gates

- [ ] Razorpay live entity, KYC, and marketplace approval
- [ ] RazorpayX account and payout approval
- [ ] Webhook secrets configured and signature test passed
- [ ] Production database with encryption and backups
- [ ] Secrets in Secrets Manager, none in env files
- [ ] HTTPS, HSTS, Secure cookies verified
- [ ] Maker-checker enforced for release and high-value payouts
- [ ] Reconciliation job running daily
- [ ] Incident runbook and on-call rota
- [ ] Legal: terms, privacy, creator agreement, grievance officer
- [ ] Tax: GST and TDS treatment confirmed
- [ ] Penetration test completed
- [ ] Load test at 3× expected peak

## 12. Current deployment status

Not deployed. The pilot runs locally on embedded PostgreSQL with the outbox worker. No live payment credential exists, and the code refuses live mode without the documented gates.
