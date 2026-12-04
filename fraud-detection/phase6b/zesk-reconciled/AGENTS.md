# Zesk engineering rulebook

Read this and `DESIGN.md` before changing anything. `DESIGN.md` governs how things look and
move; this file governs how they are built, what must stay true about the business, and how work
is verified. Where the older `AGENT.md` disagrees with either file, these two win.

## 1. The system

pnpm monorepo, Node 22+, strict TypeScript everywhere.

| Path | What |
|---|---|
| `apps/web` | Next.js (App Router), React 19, Tailwind 4 + token CSS, TanStack Query, Radix primitives, Recharts |
| `apps/api` | Express API under `/api/v1`, Zod validation, cookie sessions with CSRF |
| `apps/worker` | Outbox dispatcher, campaign-end scheduler, trending refresh (every 15 min) |
| `packages/database` | Prisma schema, migrations, `trending.ts` |
| `packages/auth` | Sessions, tokens, permissions (built-in roles and the console catalogue) |
| `packages/contracts` | Zod schemas, participation rules, campaign lifecycle table |
| `packages/financial-engine` | Double-entry ledger and journals |
| `packages/reward-engine` | CPM calculation and settlement |
| `packages/integrations` | URL resolution, embeds, platform adapters, capability registry, integrity rules |
| `packages/database/src/content.ts` | Metric sync jobs, assessments (shared by API and worker) |
| `scripts/seed.ts`, `scripts/seed-catalog.ts` | Demo data |

`apps/web/AGENTS.md` matters: this Next.js version differs from older ones. Read the bundled docs
in `node_modules/next/dist/docs/` before using a Next API from memory.

Do not replace parts of the stack. Add a dependency only when it removes real code or supplies
accessibility we would otherwise get wrong.

## 2. Business rules that must hold

**Money**

- Amounts are integer paise (`BigInt`), INR. Never floats. Never computed in the browser: the
  client sends inputs and displays what the server returns.
- Every movement is a balanced journal posted inside a database transaction with an idempotency
  key. `tests/financial/ledger-integrity.test.ts` must stay green.
- Brand fee 10% on the reward budget at funding. Creator service fee 5% at settlement.
- A campaign can never allocate more than its funded budget. Settlement locks the campaign row
  (`SELECT … FOR UPDATE`) and walks approved submissions in a fixed order.
- Payout release is maker-checker: the operator who posted a round cannot release it.
- Payout limits are **per post** (`perSubmissionCapMinor`), with an optional per-creator cap.
  "Minimum payout" is the rate applied to the minimum eligible views.

**Views and earnings**

- Only **verified** views count: a metric snapshot recorded by a reviewer with evidence, or by a
  platform API when one is connected. Self-reported numbers are never read.
- No platform statistics API is connected by default. YouTube public statistics switch on only
  with `YOUTUBE_API_KEY` and `FEATURE_YOUTUBE=1`; a reading stored from it is `verificationSource
  API` and counts like a reviewer's. Never show audience data, watch time or reach: no source
  for them exists. "Live" is shown only for numbers read from a platform in the last five minutes.
- YouTube is four switches, each off by default. `FEATURE_YOUTUBE_CONNECT`: a creator connects a
  channel with Google OAuth (`youtube.readonly` only; tokens encrypted in `social_credentials`).
  `FEATURE_YOUTUBE_ANALYTICS`: YouTube's own counts for the creator's own videos, display only,
  never stored as verified readings. `FEATURE_YOUTUBE`: public statistics by API key.
  `FEATURE_PROVIDER_AUTO_VERIFY`: a platform reading may move a post past verification, and only
  for a video the platform places on a channel that creator connected. A public link never
  establishes ownership (`resolveOwningAccount` in `apps/api/src/youtube-accounts.ts`).
- Missing is not zero. A metric with no reading is `UNAVAILABLE` in the API and "Not available"
  on screen. Every snapshot query names its `metricName`.
- Engagement rate has one definition (`engagementRate` in `packages/integrations/src/integrity.ts`):
  measured interactions ÷ views × 100, with the counted kinds returned as `basis`.
- "Approved earnings" = settled allocations + what the next settlement would allocate for
  approved, verified views, computed by `accrueEarnings` with the same CPM engine and order as
  settlement (`apps/api/src/campaign-insights.ts`).
- Rejected, withdrawn and invalidated submissions, anything under an open fraud case, and
  suspended accounts are excluded from earnings, leaderboards, analytics and trending.
- No estimated or projected payouts, anywhere.

**Campaigns**

- Status changes go through `packages/contracts/src/lifecycle.ts`. A transition not in that
  table does not exist. Every transition checks `version`, writes an audit row and increments
  `version`.
- Rules are frozen in a `CampaignRuleVersion` when a creator joins.
- Joining and submitting are decided by `evaluateJoin` / `evaluateApply` / participation rules;
  duplicates are stopped by unique indexes, not by checks alone.
- Reference materials (`CampaignAsset`) are https-only links validated by `safe-url.ts`.
  Member-only ones are withheld from the API response until the viewer has joined.

**Content, playback and integrity**

- Video plays only through each platform's official embed, from a URL the server builds out of a
  validated id (`buildEmbed`). No creator-supplied HTML, no downloading or proxying. The web
  `frame-src` policy lists exactly `EMBED_ORIGINS`; a unit test keeps the two in step.
- Outbound platform calls go to fixed hosts. Share links are followed by hand over an allow-list,
  three hops at most (`expandShortLink`). Scheduled sync skips demo campaigns.
- The submission workspace (`GET /submissions/:id/workspace`) is shaped on the server per viewer:
  creator, brand (own campaigns), admin. A creator's response never contains checks, risk,
  holds, escalations or internal notes. Unrelated viewers get 404.
- The integrity rules (`runIntegrity`, version `integrity-v1`) are decision support: sixteen
  checks with six states, signals with evidence, and a classification. No probability, no claim
  about bots. An unanswerable check is `UNAVAILABLE`, never `PASSED`. Assessments are append-only
  (`RiskAssessment`). A signal never changes an earning; only a person's decision does.
- Approval is a content decision and posts nothing to the ledger. A held post cannot be approved.
  Overrides need `verification:approve`, a reason, and write before/after to the audit log; a post
  with settled allocations cannot be invalidated (use a ledger adjustment).
- One open `MetricSyncJob` per submission (partial unique index).

**Trending** (`packages/database/src/trending.ts`)

Top 15 over seven days: 30% growth in verified views, 25% distinct creators posting, 20% approved
posts (max three per creator), 15% new joins, 10% momentum. Each signal is `log1p`-compressed and
scaled to the busiest campaign. Only live, listed, unexpired campaigns from active workspaces.
The worker stores a ranked batch; the API reads the newest and recomputes if it is over an hour
old. Never hard-code a trending list.

**Demo data**

- Every seeded campaign is `isDemo` and shown with a "Demo" mark. Seeded accounts use the
  reserved `.test` domain. Funding goes through the sandbox adapter.
- Do not put demo records in frontend code. `scripts/seed-catalog.ts` is the only source.
- `SEED_DEMO_DATA=0` refuses to seed. Never seed a database that holds real records: the seed
  clears every table first.

## 3. Security

- **Deny by default.** Every state-changing or sensitive route names its permission with
  `requirePermission`. `/api/v1/admin/*` additionally requires a platform role
  (`requireConsole`). Hiding a button is never the control.
- Permissions are resolved per request from the database, so a role edit or a suspension applies
  on the very next call. Suspended accounts are refused even with an unexpired access token, and
  their sessions are revoked.
- **Custom roles** store only console keys (`area:action`, see `CONSOLE_AREAS`). Unknown keys and
  `*` are dropped. Built-in roles are defined in code and cannot be edited or deleted.
- **No privilege escalation:** an operator can only grant, assign, edit or invite into
  permissions they hold themselves (`ungrantablePermissions`); only a Super Admin can assign
  Super Admin; nobody can change their own access; the platform owner (`isPlatformOwner`) cannot
  be suspended, demoted or removed by anyone.
- **Invitations:** 48 random bytes, only the SHA-256 hash stored, 7-day expiry, single use
  enforced by an atomic `updateMany` on `PENDING`, one pending invitation per email (partial
  unique index), a resend rotates the token. An existing account must prove its password.
- Cookies are httpOnly, SameSite=Lax; CSRF double-submit on every non-GET cookie request.
- Login, register, invitation and upload endpoints are rate limited.
- Uploads: type decided by magic bytes (PNG/JPEG/WebP only, never SVG), 4 MB cap, random file
  name, served with `nosniff`. Cover URLs accepted on a campaign must match the upload pattern.
- Validate all input with Zod at the route. Use Prisma parameters; raw SQL only as tagged
  templates.
- Email addresses are masked for roles that can view but not manage accounts. Leaderboards name
  only creators who opted in.
- Every administrative action writes an `AuditLog` row. There is no route that edits or deletes
  audit rows.
- Secrets live in `.env` (git-ignored). Never log tokens or put them in URLs other than the
  one-time invitation link.

## 4. Frontend rules

- Use the shared primitives listed in `DESIGN.md` §5. Do not style a second version of a
  button, select, tooltip, table or dialog.
- Design values come from tokens. No hex values or magic numbers in components.
- Server components fetch through `lib/server-api.ts`; client components through `lib/api.ts`
  with TanStack Query. List endpoints return card-sized records (`toCard`) and are paged.
- Filters, search and sort live in the URL.
- Heavy code is loaded when needed (the chart library loads when the chart nears the viewport).
- Do not show success before the server confirms. Optimistic updates only for reversible,
  non-financial actions.
- Every data view handles loading, empty and error.

## 5. Skill orchestration

Pick the smallest set of skills that fits the task; never run them all.

| Task | Use | Notes |
|---|---|---|
| New surface or visual direction | frontend-design, then check against `DESIGN.md` | The Zesk direction outranks a skill's defaults |
| Tokens, components, density | ui-ux-pro-max, component-family-consistency, ui-density | |
| Interaction feel, native polish | apple-design, emil-design-eng | |
| Building motion | animate, choreograph | Follow `DESIGN.md` §7 |
| Reviewing motion | review-animations, improve-animations, animation-performance | Measure, do not guess |
| Design critique | impeccable | Look for the prohibited patterns in `DESIGN.md` §10 |
| React performance and structure | Vercel React best practices, composition patterns | |
| Data and queries | PostgreSQL best practices | Keep Prisma; add indexes with a migration |

When skills conflict, resolve in this order: business rules in this file, `DESIGN.md`,
accessibility, performance, then the skill.

## 6. Verification

A change is not done because it compiles. Before calling anything complete:

```bash
pnpm -r typecheck
npx eslint apps/web/src
npx vitest run            # unit, financial, integration (needs the local database)
npx playwright test       # needs web :3000, api :4000 and a seeded database
node scripts/shoot.mjs <dir> 1440   # screenshots of every major page; add 390 for mobile
node scripts/shoot-workspace.mjs <dir> 1440 admin:/admin/submissions/<id>   # submission workspace per role
```

- Look at the screenshots. Check light and dark, 1440 and 390, and that the script reports no
  `H-OVERFLOW`.
- New logic gets a unit test; new routes that change state or expose data get an integration
  test that includes the denied case.
- Performance claims come from a production build measured with Lighthouse, not from the dev
  server.
- Schema changes are additive migrations in `packages/database/prisma/migrations`. Never reset
  a database to make a migration apply.
- Report what was verified and what was not. If something is partial, say so.

## 7. Local setup

```bash
pnpm install
pnpm db:local        # embedded PostgreSQL on :5432 (if not already running)
pnpm db:deploy
pnpm db:seed         # clears the database, then seeds demo data (211 campaigns)
pnpm dev             # web :3000, api :4000, worker :4100
```

Demo password `Demo#12345`: `owner@clipx.test` (Super Admin, platform owner), `admin@clipx.test`
(Platform Manager), `finance@clipx.test` (Finance Manager), `brand@clipx.test`,
`creator1@clipx.test`.
