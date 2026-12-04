# Zesk feature audit against the master specification

Audited 2 Dec 2026 on branch `zesk-v2-transformation`, from source and a read-only pass over
the running API. Web was not running during the audit, so visual claims rest on code and on the
earlier screenshot pass, not on fresh screenshots. `pnpm -r typecheck` passes.

Status: **Done** meets the spec · **Partial** works with a named gap · **Missing** not built.
Phase 2 items (video player, submission workspace, verification checks, integrity engine,
metric sync, hold/clarify/escalate/override) are marked *in progress (Phase 2)* and not audited.

## 1. Design system

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 05 | Colour tokens | Done | `apps/web/src/app/styles/tokens.css` (45 values, light + dark) | |
| 05 | No hex in components | Partial | 0 hex in product `.tsx`; `lib/cover-art.ts` (12, generated art palettes), `landing/journey.tsx` (3), `app/layout.tsx` (3, theme-color meta). CSS outside tokens: `app.css` 18, `os.css` 15, `landing.css` 24 | Move the 33 raw hex values in `app.css`/`os.css` to tokens |
| 05 | Legacy utility colours | Partial | `text-gold*`, `bg-paper`, `border-line-light` in `app/page.tsx` (15), `app/wallet/page.tsx` (15), `brand/page.tsx` (7), `member-actions.tsx` (8) | Old palette names still drive four creator/brand screens |
| 06 | One icon family | Done | Lucide only; platform marks in `components/os/platform-icon.tsx` | |
| 06 | Central icon registry | Missing | icons imported per file | No registry; low value, skip unless asked |
| 06 | Icon buttons named + tooltip | Partial | `shell.tsx:225-226` uses `title`, not `Tip` | Replace `title=` with `Tip` on shell icon buttons |
| 07 | Type and control scale | Done | 15px rem, `--control-h*` in tokens; `DESIGN.md` §2 | |
| 07 | Tabular numerals | Done | `tabular-nums` on money and counts | |
| 08 | Spacing, radii, surfaces | Done | tokens + `os.css`; translucency limited to floating layers | |
| 10 | Shared primitives | Partial | `components/os/*`, `admin/kit.tsx`, `primitives.tsx` | Missing from the kit: date-range picker, currency input, slider, split button, context menu, offline state, permission-denied state outside admin |
| 10 | No native `<select>` | Done | only `os/select.tsx:367` (hidden form mirror); pages pass `<option>` to the `NativeSelect` drop-in | |
| 10 | One version of each component | Partial | `app/submissions/page.tsx:137`, `app/campaigns/page.tsx` use old `.segmented`/`.toolbar`; `<Card>` ×7 in `app/wallet`, ×6 in `brand/page.tsx` | Creator pages and brand dashboard predate `os/*` and `admin/kit` |
| 11 | Motion tokens and patterns | Done | `--dur-*`, `--ease-*`; living covers, view transitions (`app.css:2629`), wizard, segmented thumb | |
| 11 | Reduced motion | Done | `prefers-reduced-motion` in `app.css`, `landing*.css`, `creator-insights.css`; scheduler stops in `living-cover.tsx` | |
| 11 | No motion settings | Done | `preferences.tsx` has none | |
| 12 | Content reduction | Partial | titles + `InfoTip` on Discover, campaign, admin | Creator pages still carry paragraphs: `app/submissions/page.tsx:127,204-212`, `brand/review/page.tsx:181` subtitle |

## 2. Shell and navigation

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 09 | Sidebar, collapse, active state | Done | `components/shell.tsx:172,199-227` | |
| 09 | Workspace switcher | Partial | API `auth.ts:219 /workspaces/switch`; shell shows a label only (`shell.tsx:149`) | No switcher control in the sidebar |
| 09 | Command palette (Cmd+K) | Missing | no `metaKey`/`cmdk` anywhere in `apps/web/src` | Build palette + a permission-scoped `/search` endpoint |
| 09 | Notifications in top bar | Missing | list only inside `app/profile/page.tsx:432`; no bell in `shell.tsx` | Bell with unread count and popover; mark-all-read |
| 09 | Unsaved-change protection | Partial | wizard autosaves to `localStorage` (`brand/new/page.tsx:163`) | No `beforeunload`/route guard on profile, role editor, draft forms |
| 09 | Invalid-route and error handling | Partial | `app/not-found.tsx`, `campaigns/[slug]/error.tsx` | No `error.tsx`/`loading.tsx` for `(product)` group; no `global-error.tsx` |
| 09 | Filters in URL | Partial | Discover (`lib/discover-query.ts`), creator submissions | Brand Reviews, Payouts and admin lists keep filter state in React only (`admin/kit.tsx:68`) |

## 3. Public and discovery

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 13 | Landing rebuild | Done | `app/page.tsx`, `components/landing/*`, journey; no fabricated testimonials | Mobile LCP about 4s on slow 4G (measured earlier) |
| 14 | Discover sections, search, filters, sort | Done | `discover/page.tsx`, `discover/toolbar.tsx`, `api/src/catalog.ts` | |
| 14 | Recommended | Partial | `campaigns.ts:165-172` profile-based, falls back to newest | No signal from past joins or approvals |
| 14 | Living covers, scheduling | Done | `discover/living-cover.tsx` (max 4 active) | |
| 14 | Muted video previews on cards | Missing | covers are images only | In progress (Phase 2) for reference videos |
| 14 | Card content | Done | `campaign-card.tsx`; no estimator | |
| 14 | Demo seed, 200 campaigns | Done | `scripts/seed-catalog.ts`; `isDemo`; `.test` accounts | Seed creates only `views` snapshots (`seed-catalog.ts:496`): no likes/comments/shares |
| 14 | Trending top 15 | Done | `packages/database/src/trending.ts`, `CampaignTrendingSnapshot`, worker refresh `worker/src/index.ts:79`, `tests/unit/trending.test.ts` | |
| 15 | Campaign header, terms, budget ring | Done | `campaign-detail.tsx`, `campaign/insights.tsx` | |
| 15 | Earnings by platform, leaderboard, analytics | Done | `api/src/campaign-insights.ts` (`accrueEarnings`, `buildLeaderboard`, `buildViewSeries`), chart lazy via `next/dynamic` (`insights.tsx:5`) | Custom date range not offered; fixed ranges only |
| 15 | Reference materials CRUD, reorder, gating | Done | `routes/campaign-extras.ts:99-196`, `safe-url.ts` | No UI to edit a resource in place after creation outside the wizard (verify in browser) |

## 4. Creator console

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 16 | Dashboard | Partial | `app/page.tsx`, `creator-overview.tsx` | Old card styling; `creator-overview.tsx` has no error state |
| 16 | Join, eligibility, leave | Done | `contracts/participation.ts`, `campaigns.ts:701 /:id/membership`, unique `(campaignId, creatorId)` | |
| 16 | Submit: validation, duplicates, expiry | Done | `submissions.ts:30-99`, `@@unique([platform, externalContentId])` | Shortened links (`vm.tiktok.com`, `fb.watch` ids, `youtu.be` with params) only partly normalised: in progress (Phase 2) |
| 16 | Submission tracking and reasons | Partial | `app/submissions/page.tsx` | Old list styling; no detail view; no correction or appeal path after rejection |
| 16 | Wallet, payouts, payout accounts | Partial | `routes/wallet.ts`, `app/wallet/page.tsx` | Page has no error state (0 `isError`); `/wallet` loads every earning with no limit (`wallet.ts:77`) |
| 16 | Resources, no calculators | Done | estimator removed (`payout-estimator.tsx` deleted) | |
| 11§P2 | Social account connect | Missing | models `SocialAccount`, `SocialCredential`, `OAuthState` exist; only `GET /me/social-accounts` (`creator-insights.ts:187`) | In progress (Phase 2); needs provider credentials |

## 5. Brand console

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 17 | Dashboard | Partial | `brand/page.tsx` (485 lines, 6 `<Card>`) | Old styling; no error state; `/brand/dashboard` loads all campaigns unpaged (`brand.ts:25`) |
| 17 | Campaign lifecycle actions | Done | `contracts/lifecycle.ts`, `campaign-extras.ts:211`, version check + audit | No "edit after publish" flow beyond resources and lifecycle |
| 17 | Six-step wizard, autosave, preview, upload | Done | `brand/new/page.tsx`, `routes/uploads.ts`, `tests/e2e/workflows.spec.ts:7` | Autosave is device-local only; no server draft |
| 17 | Funding before publish | Done | quote → order → webhook → `ACTIVE` (`app.ts:109-168`), sandbox adapter | See defect F1 below |
| 18 | Reviews queue | Partial | `brand/review/page.tsx` (DataTable + Drawer, bulk approve) | Link-out only, no player or metrics tabs: in progress (Phase 2). `/brand/submissions` capped at 200, filtered client-side |
| 18 | Payouts view | Done | `brand/payouts/page.tsx`, `brand.ts:148` | No export; earnings capped at 300 without paging |

## 6. Admin console

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 19 | Modules and navigation | Done | `admin/[module]/page.tsx`, `components/admin/modules.tsx` | |
| 19 | Overview with action queue | Done | `admin.ts:25 /dashboard`, `admin/page.tsx` | `admin/page.tsx` has no loading skeleton |
| 19 | Users, brands: search, suspend, restore | Done | `admin.ts:488-642`, sessions revoked on suspend | No per-user activity view |
| 19 | Campaign approval, feature, suspend | Done | `admin.ts:108-290` | |
| 19 | Platform configuration | Partial | `admin.ts:723-770` flags only | Fees, categories, payout policy and platforms are code constants; no versioned settings editor |
| 19 | Reports, exports | Partial | `admin.ts:771 /inquiries`, `/analytics` | No CSV export route exists although `finance:export`, `reports:export`, `audit:export` permissions are defined |
| 19 | Audit log viewer | Done | `admin.ts:453` | |
| 20 | Invitations | Done | `routes/team.ts` (hashed token, 7-day expiry, atomic accept, partial unique index `migration 20261202120000:89`), `tests/integration/team-rbac.test.ts` (18 cases) | Link is copied by hand: no email delivery (`worker/handlers.ts:100`) |
| 20 | Custom roles, escalation guards | Done | `auth/permissions.ts` (`CONSOLE_AREAS`, `ungrantablePermissions`), platform-owner protection | |
| 20 | Step-up for sensitive actions | Missing | no MFA/TOTP or re-auth anywhere | Re-enter password before payout release, role edits, suspensions |

## 7. Backend, data and money

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 21 | Modular structure | Partial | engines in packages; routes thin for money | `routes/campaigns.ts` (865), `admin.ts` (785), `team.ts` (602) hold business logic inline; no service layer for reviews |
| 21 | Validation at the route | Done | Zod schemas in `contracts/schemas.ts`; `brand.ts:87` casts `status as never` unvalidated | Validate `status` query on `/brand/submissions` and `admin.ts:296` against the enum (bad value → 500) |
| 21 | Logging, monitoring | Partial | request ids, `/health/*` on API and worker | No structured logger, no error reporting wired (`SENTRY_DSN` unused) |
| 22 | Schema coverage | Done | 60 models, 42 indexes, unique keys on membership, submission, idempotency, webhook | |
| 22 | Database-level invariants | Missing | no `CHECK (` in any migration | Add checks: `allocatedMinor + reservedMinor <= rewardBudgetMinor`, amounts `>= 0`, ledger entry amount `> 0` |
| 22 | Audit-log immutability | Partial | no update/delete route | App-level only; add a trigger rejecting `UPDATE`/`DELETE` on `audit_logs` and `ledger_entries` |
| 22 | Soft delete, retention | Missing | 0 `deletedAt`; 37 `onDelete: Cascade` | Document retention; confirm no cascade can remove financial rows |
| 23 | Lifecycle table enforced | Done | `contracts/lifecycle.ts`; `guards.test.ts` | |
| 23 | Join and submit rules | Done | `participation.ts` (17 unit cases), unique indexes | |
| 24 | Integer paise, balanced journals, idempotency | Done | `financial-engine/ledger.ts:101`, `journals.ts`, `tests/financial/ledger-integrity.test.ts` | |
| 24 | Settlement locking, no overspend | Done | `reward-engine/settlement.ts:64 FOR UPDATE`, `settlement-idempotency.test.ts` | No test with two concurrent settlements racing |
| 24 | Maker-checker | Done | `maker-checker.test.ts` | |
| 24 | Withdrawals | Done | `wallet.ts:335` idempotency key, `withdrawal-idempotency.test.ts` | Feature flag off by default; payout provider is sandbox |
| 24 | Refunds, disputes, adjustments | Partial | `postRefund` journal (`journals.ts:271`), `ledger:adjust` permission | No route or UI for refund, dispute or manual adjustment |
| 24 | Reconciliation | Missing | `ReconciliationItem` model unused | No reconciliation job or report |
| 24 | Webhook safety | Partial | signature check + `@@unique([provider, providerEventId])` (`app.ts:119-136`) | See F1, F2 |
| 25 | Metric definitions and sources | Partial | `SubmissionMetricSnapshot` (source, definition version, evidence) | Only `views`; sync handler is a stub that notifies admins (`worker/handlers.ts:60`): in progress (Phase 2) |
| 26 | API contracts | Partial | envelope, error codes, shared types (`contracts/errors.ts`) | "Not found" returns `INTERNAL_ERROR`/500 across routes (e.g. `submissions.ts:162,246`); no `NOT_FOUND` code. `docs/OPENAPI.yaml` not regenerated |
| 26 | Paging | Partial | catalog and admin lists paged | Unbounded: `wallet.ts:77` (earnings), `brand.ts:25,74` (campaigns), `brand.ts:221` (members), `campaigns.ts:210-216`, `team.ts:113,177`, `drafts.ts:102`, `creator-insights.ts:82-95` |
| 26 | Session expiry handling in client | Partial | `lib/api.ts` throws `ApiError` | No automatic refresh-and-retry on 401 in the client (verify in browser) |

## 8. Security

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 27 | Deny by default | Done | `requirePermission` on every state-changing route except auth, own profile, own notifications, public inquiry, invitation accept (all intended) | |
| 27 | Object-level checks | Done | workspace match on approve/reject/sample (`submissions.ts:300,327,415`), `userId` scoping in wallet, notifications | `GET /submissions/:id` lets any member of the brand workspace read, without `submission:read` (`submissions.ts:250`) |
| 27 | Cookies, CSRF, refresh rotation | Done | `http/context.ts:96`, `auth/session.ts:111-128` reuse detection | |
| 27 | Rate limits | Done | global 180/min (`app.ts:56`), auth, uploads, invitations, inquiries | No limiter on submission create or review actions beyond the global one |
| 27 | Uploads | Done | magic bytes, 4 MB, random name, `nosniff` (`uploads.ts`) | Local disk only |
| 27 | SSRF / URL safety | Done | `safe-url.ts` (https only, private ranges refused); server never fetches user URLs | |
| 27 | Email verification | Missing | `auth.ts:53` sets `emailVerifiedAt` null outside dev/test; nothing reads it; no verify route | Accounts in production are never verified and never blocked |
| 27 | Password reset | Missing | no route | |
| 27 | Web security headers / CSP | Missing | `next.config.ts` has no `headers()`; no middleware/proxy file | API has helmet; the web origin sends no CSP, frame or referrer policy. Phase 2 embeds need a `frame-src` allowlist |
| 27 | Secret handling | Done | `.env` ignored; tokens hashed | |
| 27 | Security tests | Missing | `tests/security/` empty | Cross-tenant and IDOR cases live only partly in `team-rbac` and `creator-workspace` tests |

## 9. Quality

| § | Area | Status | Evidence | Gap |
|---|---|---|---|---|
| 28 | Lazy charts, card payloads, cover scheduling | Done | `toCard`, `next/dynamic`, living-cover scheduler | |
| 28 | Images | Partial | 14 raw `<img>`, 0 `next/image` | No responsive `srcset`; uploaded covers served at original size |
| 28 | Lighthouse | Partial | earlier run: desktop 95+, mobile Discover/campaign 86–87 | Mobile LCP |
| 28 | Query efficiency | Partial | see §26 paging | `/brand/dashboard`, `/brand/payouts` do in-memory sums over full sets |
| 29 | Responsive | Partial | `tests/e2e/responsive.spec.ts` (3 cases, 390px) | 360/430/768/1024/1920 not covered by tests or the screenshot script |
| 30 | Accessibility | Partial | Radix primitives, focus ring, chart summaries; Lighthouse a11y 100 on five public pages | Authenticated pages not audited with axe; `os-check` custom checkbox and drawer forms unverified with a screen reader |
| 31 | In-app notifications | Partial | `Notification` model with `dedupeKey`, created on approve/reject/verify | No bell; no types for payout completed/failed, campaign status change; no preferences |
| 31 | Background jobs | Partial | outbox dispatcher with retries, campaign-end scheduler, trending | Email delivery disabled; no reconciliation, no metric sync (Phase 2); job failures not shown in the console (`job:retry` permission has no route) |
| 33 | Unit and financial tests | Done | 9 unit files (91 cases), 2 financial (21) | |
| 33 | Integration tests | Partial | 7 files, 40 cases | No route tests for: campaigns CRUD/funding, submissions approve/reject (incl. denied case), admin verify-manual, brand routes, uploads, resources, notifications, webhook |
| 33 | End-to-end | Partial | 5 specs, 20 cases | No creator journey (join → submit → review → earnings), no brand review, no payout release |
| 33 | Load tests | Missing | `tests/load/` empty | |
| 34 | Production readiness | Partial | health endpoints, env validation (`config/env.ts`), additive migrations | No CI config, no backup/rollback runbook beyond `docs/DEPLOYMENT.md`, uploads on local disk, no email, Sentry unwired, package names and cookies still `clipx` |
| 03 | Project docs | Partial | `AGENTS.md`, `DESIGN.md`, `docs/ARCHITECTURE.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `TEST_PLAN.md` exist | Several predate Zesk 2.0; no `IMPLEMENTATION_PLAN.md` |

## 10. Defects found

| ID | Severity | Where | Defect |
|---|---|---|---|
| F1 | High (financial) | `apps/api/src/app.ts:139-165` | The payment webhook never compares the captured amount (`payload.payment.entity.amount`) with `order.amountMinor`. A signed `payment.captured` for a smaller amount on the same order funds the full budget and activates the campaign. `PAYMENT_AMOUNT_MISMATCH` exists but is unused here. Fix: reject when amount or currency differs. |
| F2 | Medium (financial) | `apps/api/src/app.ts:119-136,144` | Duplicate-delivery check is read-then-insert outside the funding transaction, and `order.status !== "CAPTURED"` is read outside it too. Two simultaneous deliveries: one hits the unique index and returns 500 (provider retries), or both pass the status read. The ledger is protected by `idempotencyKey funding:<paymentId>`, so no double posting, but the campaign `version` can increment twice. Fix: insert the event and lock the order inside one transaction; return 200 on unique conflict. Also, when the event id header is missing the key becomes `unknown_<timestamp>`, which defeats deduplication. |
| S1 | High (security) | `apps/api/src/routes/auth.ts:53` | Outside dev/test, accounts are created unverified and nothing ever checks `emailVerifiedAt`. Anyone can register any address and act as that identity. |
| S2 | Medium (security) | `apps/web/next.config.ts` | Web origin sends no Content-Security-Policy, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy` or `Permissions-Policy`. |
| S3 | Low | `apps/api/src/routes/brand.ts:87`, `admin.ts:296` | Unvalidated `status` query cast into a Prisma enum filter: a bad value produces a 500, not a 400. |
| D1 | Medium (integrity) | migrations | No database check constraints or immutability triggers; budget and ledger invariants depend entirely on application code. |
| A1 | Low | many routes | Missing records answer `INTERNAL_ERROR` with status 500 instead of 404, which pollutes error monitoring and misleads clients. |

No broken authorization on money movement was found: settlement, release, withdrawal and ledger
routes all name a permission, and maker-checker holds in tests.

## 11. Top 15 gaps

1. **Webhook amount check (F1)**: verify captured amount and currency against the order before funding. S
2. **Webhook atomicity (F2)**: event insert + order lock + funding in one transaction; 200 on duplicate; no timestamp fallback key. S
3. **Email verification and password reset (S1)**: token routes, enforcement on login for unverified accounts, pages; needs an email sender or a logged link in dev. M
4. **Web security headers and CSP (S2)**: `headers()` in `next.config.ts` with a `frame-src` allowlist for the Phase 2 players. S
5. **Database invariants (D1)**: additive migration with check constraints on budget and amounts, and triggers that reject update/delete on `audit_logs` and `ledger_entries`. S
6. **Route tests for review and verification**: approve, reject, verify-manual, brand queue, including denied and cross-workspace cases; fill `tests/security`. M
7. **Unbounded queries**: page or cap `wallet.ts:77`, `brand.ts:25,74,221`, `team.ts:113,177`, `drafts.ts:102`; server-side filter for `/brand/submissions`. M
8. **Notifications in the shell**: bell, unread count, popover, mark all read; add payout and campaign-status notification types. M
9. **Command palette (Cmd+K)** with a permission-scoped search endpoint. M
10. **Creator pages on the shared kit**: Submissions, Wallet, Overview, My campaigns still use old cards, old segmented control and legacy colour names; Wallet and Overview lack error states. L
11. **Brand dashboard on the shared kit** with an error state and paged data. M
12. **404 semantics (A1) and enum validation (S3)**: add `NOT_FOUND`, validate `status` filters. S
13. **Exports and job visibility**: CSV for payouts, ledger, audit (permissions already exist); failed outbox jobs listed in the console with retry. M
14. **End-to-end creator and brand journeys**: join → submit → verify → approve → settle → release in Playwright; add 768 and 1024 widths to the responsive spec and screenshot script. M
15. **Refund, adjustment and reconciliation surfaces**: routes and console UI over the existing journals; reconciliation job using `ReconciliationItem`. L

Deliberately left for the owner to decide: step-up authentication for sensitive actions,
server-side wizard drafts, object storage for uploads, email provider, and renaming `clipx`
packages and cookies.
