# Local installation and future application changes

Use the complete fraud-detection directory. Python 3.9+ standard library is sufficient for the dashboard, service and replay client. integration/requirements.txt records runtime dependencies. The isolated historical research tests use ml-research/requirements.txt. No package installation is required for the shadow path.

From fraud-detection/, run the standalone dashboard with `python3 dashboard/app.py` (default port 4400). To start the integration build and its dashboard in a separate terminal:

```sh
ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/shadow.py
```

Then, from the same directory:

```sh
ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/replay.py
```

Visit http://127.0.0.1:4415/#queue and search synthetic_clip_a. Select Reviewer, open Review, move the case to Under review, and record an inconclusive outcome with rationale. Inspect History, Evidence and Analytics. Replay preserves the saved human decision. The integration/.env.example settings must be exported explicitly. Omitting the flag disables ingestion. Keep port and worker flag consistent across terminals.

On first start, the service creates dashboard/data/shadow-v1.sqlite, applies phase3c/migrations/001.sql at user_version 0 and seeds its dashboard. The shadow receipt table is created idempotently on readiness or ingestion. An unsupported schema version fails startup. The standalone-only entry point retains dashboard/data/synthetic.sqlite. Stop the corresponding process before making a protected offline copy of runtime data. Never delete an existing database as an upgrade procedure.

## Future change list, subject to approval

1. Recompare the approved main commit with the archive and review schema drift. In packages/config/src/env.ts add typed disabled-by-default integration settings, deadlines and a secret reference. Define an app-owned versioned event projection in a new packages/contracts/src/fraud-events.ts and export from packages/contracts/src/index.ts.
2. In apps/api/src/routes/submissions.ts and admin.ts create independent post-commit delivery events transactionally with the originating changes. Preserve existing validation and verification jobs. Introduce a distinct, permissioned claim input only after measurement definitions and ownership are agreed.
3. Add apps/worker/src/fraud-delivery.ts. In apps/worker/src/outbox.ts and index.ts isolate advisory job consumption, cursor, retry budget and failure reporting. Reuse packages/integrations/src/content.ts for platform identity. Never call a fraud endpoint on the financial path.
4. Replace integration/shadow.py fixture loading and demo auth with approved scoped projections, signed service credentials, consent checks, immutable event revisions and durable production storage. Preserve the versioned detection/assessment contract. Any new delivery/case-reference fields need reviewed migrations under packages/database/prisma/migrations and explicit relations in schema.prisma. No shared ledger or fraud-service database writes.
5. Add a scoped apps/api/src/routes/fraud-intelligence.ts proxy, mount via apps/api/src/app.ts, and extend packages/auth/src/permissions.ts plus role provisioning for fraud read/review. Add the tab in apps/web/src/app/admin/page.tsx and components under apps/web/src/components/fraud-intelligence/. Reuse AppShell and Logo. Limit grants to authorized organizations and assigned reviewers.
6. Test rollback, producer contract drift, retries, tenant denial, deleted consent, missing periods, throughput and payout independence in a non-production environment. Pilot with a read-only flag. Roll back by stopping independent delivery, revoking credentials and disabling the tab. Preserve audit history and existing financial jobs. Production activation needs separate approval.
