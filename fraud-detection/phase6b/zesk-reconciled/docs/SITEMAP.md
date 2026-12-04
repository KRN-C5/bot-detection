---
status: active
verified_against: apps/web/src/app, apps/api/src/routes
owner: product
---

# Sitemap

## Public

| Path | Page | State |
|---|---|---|
| `/` | Home: positioning, live campaigns, payout models, trust | Implemented |
| `/discover` | Campaign marketplace with search, platform, model, sort | Implemented |
| `/campaigns/[slug]` | Campaign detail, frozen rules, join, submit | Implemented |
| `/creators/[username]` | Public creator profile | API exists, page not built |
| `/login` | Sign in with demo accounts | Implemented |
| `/register` | Creator or brand registration | Implemented |
| `/legal/terms` | Terms of service | Placeholder, not built |
| `/legal/privacy` | Privacy policy | Placeholder, not built |
| `/legal/creator-agreement` | Creator payout terms | Placeholder, not built |
| `*` | Branded 404 | Implemented |

## Creator workspace

| Path | Page | State |
|---|---|---|
| `/app` | Overview: available balance, submissions, recommended campaigns | Implemented |
| `/app/submissions` | Submission list with review-state filters | Implemented |
| `/app/wallet` | Balance, ledger entries, withdrawals, payout accounts | Implemented |
| `/app/campaigns` | Joined campaigns | Not built; overview links to discover |
| `/app/notifications` | Notification centre | API exists, page not built |
| `/app/settings` | Profile, social accounts, security | Not built |
| `/app/support` | Support threads | Not built |

## Brand workspace

| Path | Page | State |
|---|---|---|
| `/brand` | Dashboard: metrics, budget chart, campaign list, creators | Implemented |
| `/brand/new` | Campaign builder with CMP rules and funding preview | Implemented |
| `/brand/review` | Review queue: approve, reject with reason | Implemented |
| `/brand/campaigns/[id]` | Campaign operations, edit, pause, close | Not built; list links to public detail |
| `/brand/billing` | Invoices, payment methods, GST details | Not built |
| `/brand/team` | Members and roles | Not built |
| `/brand/settings` | Brand profile and notifications | Not built |

## Platform admin

| Path | Page | State |
|---|---|---|
| `/admin` | Console: metrics, campaign approval, verification, settlement, ledger | Implemented |
| `/admin/users` | User search and suspension | API exists, page not built |
| `/admin/fraud` | Fraud cases and holds | Seed data exists, page not built |
| `/admin/flags` | Feature flags | Seed data exists, page not built |
| `/admin/audit` | Audit log browser | API exists, page not built |

## API surface

All routes are under `/api/v1`.

| Group | Routes |
|---|---|
| Health | `GET /health/live`, `GET /health/ready` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/sessions`, `POST /auth/workspaces/switch` |
| Campaigns | `GET /campaigns`, `GET /campaigns/:idOrSlug`, `POST /campaigns`, `POST /campaigns/:id/submit-for-review`, `POST /campaigns/:id/join`, `GET /campaigns/:id/membership`, `POST /campaigns/:id/funding/quote`, `POST /campaigns/:id/funding/order` |
| Submissions | `POST /campaigns/:id/submissions`, `GET /submissions/me`, `GET /submissions/:id`, `POST /submissions/:id/approve`, `POST /submissions/:id/reject` |
| Wallet | `GET /wallet`, `GET /wallet/transactions`, `GET /wallet/earnings`, `POST /withdrawals/quote`, `GET /payout-accounts`, `POST /payout-accounts`, `GET /withdrawals`, `POST /withdrawals` |
| Brand | `GET /brand/dashboard`, `GET /brand/campaigns`, `GET /brand/submissions`, `GET /brand/creators` |
| Admin | `GET /admin/dashboard`, `GET /admin/campaigns`, `POST /admin/campaigns/:id/approve`, `POST /admin/campaigns/:id/reject`, `GET /admin/submissions`, `POST /admin/submissions/:id/verify-manual`, `POST /admin/campaigns/:id/settle`, `POST /admin/payout-rounds/:id/release`, `GET /admin/ledger/transactions`, `GET /admin/audit-logs`, `GET /admin/users` |
| Public | `GET /creators/:username`, `GET /notifications`, `POST /notifications/:id/read` |
| Webhooks | `POST /webhooks/razorpay/payments` |

## Navigation rules

- The header shows Discover and a single primary action based on session state.
- The app shell shows only sections the active workspace can access.
- A brand visiting a creator-only route sees an explanation, not a crash.
- Admin routes are never linked from creator or brand navigation.
- A 404 never leaks whether a private campaign exists.

## Next phase routes

- `/brand/campaigns/[id]/edit`
- `/brand/campaigns/[id]/applications`
- `/app/settings/social`
- `/admin/fraud/[caseId]`
- `/admin/reconciliation`
- `/agencies`
- `/help`
