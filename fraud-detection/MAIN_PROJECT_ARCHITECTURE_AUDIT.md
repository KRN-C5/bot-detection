# Main application inspection

Evidence comes from Project vyral 501.zip supplied locally, including working-tree changes beyond archived Git HEAD 6d6cd848c5f14fc7c3ee83d04f2828cbefe43c6f. The snapshot is the integration baseline for this report. The requested upstream is https://github.com/KRN-C5/project-vyral-501. Upstream parity and deployed behavior have not been verified.

| Area | Observed implementation and limits |
|---|---|
| Structure and languages | pnpm workspace with TypeScript apps/web, apps/api, apps/worker and packages for contracts, auth, integrations, configuration, database, utilities, finance and rewards. |
| Web | apps/web/package.json pins Next 16.4.6 and React 19.3.1. App Router, React Query, Radix tabs/dialog, Tailwind utilities, Zod and Recharts. AdminConsolePage is a real client of /admin/dashboard, /admin/submissions and ledger routes. |
| HTTP and identity | apps/api/src/app.ts mounts Express 5.3.0 routers under /api/v1 with requestContext, attachAuth and csrfGuard. packages/auth/src/session.ts and permissions.ts support stored sessions and role-based permissions. Organization scope needs an explicit service grant per case. |
| Users and organizations | Prisma User and CreatorProfile identify creator accounts. OrganizationMember, OrganizationBrand and UserRole link brand workspaces, roles and organizations. Worker notifications select PLATFORM_ADMIN, SUPER_ADMIN and RISK_REVIEWER. These role names alone grant no cross-tenant service access. |
| Campaign lifecycle | campaignsRouter implements create, submit for review, join, funding quotes/orders. Campaign.activeRuleVersionId and CampaignMember.ruleVersionId bind accepted rules. brandRouter provides campaign data for the brand workspace. |
| Clips and tracking | submissionsRouter resolves canonical platform/content IDs, checks membership and duplicates, inserts submission, audit and outbox in a transaction. Manual verification creates a views snapshot and starts a tracking window. handleMetricSync prompts manual entry. No authorized automatic engagement retrieval established. |
| Money | reward-engine/src/settlement.ts settles campaigns and releases payout rounds. RewardCalculation, RewardAllocation, Earning and ledger entries record financial results. walletRouter handles balances, payout accounts and withdrawals. These operations remain solely in Zesk. |
| Providers | packages/integrations/src/content.ts parses URLs. SocialAccount, SocialCredential and OAuthState schema exist. Credentials/schema do not establish analytics entitlement. Payment webhook mounted at /api/v1/webhooks/razorpay/payments. |
| Storage and deployment | packages/database/prisma/schema.prisma and migrations target PostgreSQL. apps/worker/src/outbox.ts dispatches persisted jobs and schedules ended campaigns. docs/DEPLOYMENT.md describes a pilot with local PostgreSQL and a planned managed setup. Runtime state and production topology unverified. packages/config/src/env.ts validates environment through parseEnv. Secret values were unnecessary. |
| Brand and UI | apps/web/src/components/logo.tsx and globals.css define the original Zesk wordmark. apps/web/public/fonts holds its Archivo asset. Archive also has legacy dashboard tokens and decorative type. Phase 4B locks the standalone interface to the supplied palette and Inter. |
| Tests | tests/unit covers money, CPM and estimates. tests/financial/ledger-integrity.test.ts and tests/integration cover auth, maker-checker, settlement and withdrawal idempotency. Main app suites were inspected only. |
| Missing or partial | FraudCase and Submission.riskAssessmentId are storage affordances. No deployed advisory-service contract, standalone reward-view claim submission, provider correction feed, review ownership policy or permission-scoped fraud workspace established. No evidence of viewer-level analytics. |

Verified ZIP SHA-256: 43ae32219536bb98d03274a32b470563f5cd0fc21d8b6c3bc7747336d2eb4886.
