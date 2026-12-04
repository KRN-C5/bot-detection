# Source change impact matrix — initial classification

Status: preliminary; individual semantic review and compatibility verification remain open. Base bd4b2f71af85790f95a2f1dc226d70288392466a; local revision aa39a6c5a265bb5ef4f2f89968aef88f73d8ccd4.

| File | Initial impact |
|---|---|
| `.env.example` | Configuration and secret handling; verify synthetic gating. |
| `AGENTS.md` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `apps/api/src/account.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/api/src/app.ts` | API routes and authorization; compatibility review pending. |
| `apps/api/src/campaign-insights.ts` | API routes and authorization; compatibility review pending. |
| `apps/api/src/content-runtime.ts` | Submission lifecycle, campaign ownership and engagement evidence; integration overlap requires review. |
| `apps/api/src/routes/auth-google.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/api/src/routes/auth.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/api/src/routes/content.ts` | Submission lifecycle, campaign ownership and engagement evidence; integration overlap requires review. |
| `apps/api/src/routes/creator-insights.ts` | API routes and authorization; compatibility review pending. |
| `apps/api/src/routes/social-accounts.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/api/src/routes/submissions.ts` | Submission lifecycle, campaign ownership and engagement evidence; integration overlap requires review. |
| `apps/api/src/youtube-accounts.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/web/next-env.d.ts` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/next.config.ts` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/app/(product)/app/profile/page.tsx` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/app/styles/app.css` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/app/styles/creator-insights.css` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/components/auth-forms.tsx` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/web/src/components/connected-accounts.tsx` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/web/src/components/discover/catalog-grid.tsx` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/components/google-sign-in.tsx` | Authentication and creator identities; review identity and authorization boundaries. |
| `apps/web/src/components/member-actions.tsx` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/components/providers.tsx` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/web/src/components/sign-in-methods.tsx` | Frontend; no integration modification; indirect API contract impact to review. |
| `apps/worker/src/index.ts` | Background workers; analytics loop and prior sync loop combined; runtime verification pending. |
| `packages/auth/src/google.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `packages/auth/src/index.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `packages/config/src/env.ts` | Configuration and secret handling; verify synthetic gating. |
| `packages/contracts/src/profile.ts` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `packages/database/prisma/migrations/20261203160000_google_sign_in/migration.sql` | Database/schema; review migration ordering and generated client compatibility. |
| `packages/database/prisma/migrations/20261203180000_youtube_connect/migration.sql` | Database/schema; review migration ordering and generated client compatibility. |
| `packages/database/prisma/migrations/20261203200000_youtube_analytics/migration.sql` | Database/schema; review migration ordering and generated client compatibility. |
| `packages/database/prisma/schema.prisma` | Database/schema; review migration ordering and generated client compatibility. |
| `packages/database/src/content.ts` | Submission lifecycle, campaign ownership and engagement evidence; integration overlap requires review. |
| `packages/database/src/index.ts` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `packages/database/src/youtube-access.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `packages/database/src/youtube-analytics-sync.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `packages/integrations/src/index.ts` | Provider integration; no live ingestion; compatibility review pending. |
| `packages/integrations/src/video.ts` | Provider integration; no live ingestion; compatibility review pending. |
| `packages/integrations/src/youtube-analytics.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `packages/integrations/src/youtube-oauth.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `packages/reward-engine/src/eligibility.ts` | Rewards and payouts; preserve upstream behavior; no integration edits. |
| `packages/reward-engine/src/index.ts` | Rewards and payouts; preserve upstream behavior; no integration edits. |
| `packages/reward-engine/src/settlement.ts` | Rewards and payouts; preserve upstream behavior; no integration edits. |
| `packages/utilities/src/ids.ts` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `pnpm-lock.yaml` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `scripts/rotate-encryption-key.ts` | Supporting configuration, contracts or tooling; inspect for indirect integration effects. |
| `scripts/verify-youtube-connection.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `tests/e2e/connected-accounts.spec.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `tests/e2e/google-sign-in.spec.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `tests/integration/content-workspace.test.ts` | Submission lifecycle, campaign ownership and engagement evidence; integration overlap requires review. |
| `tests/integration/google-auth.test.ts` | Authentication and creator identities; review identity and authorization boundaries. |
| `tests/integration/youtube-analytics.test.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `tests/integration/youtube-connect.test.ts` | Engagement evidence/provider analytics; preserve upstream behavior; fixture mapping needs review. |
| `tests/unit/money.test.ts` | Rewards and payouts; preserve upstream behavior; no integration edits. |
