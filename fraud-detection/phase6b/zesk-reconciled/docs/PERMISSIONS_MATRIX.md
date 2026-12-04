---
status: active
verified_against: packages/auth/src/permissions.ts, packages/auth/src/session.ts
owner: security
---

# Permissions Matrix

Enforced on the server. UI hiding is a convenience, never a control.

## 1. Roles

| Key | Scope | Purpose |
|---|---|---|
| `CREATOR` | user | Own profile, submissions, wallet |
| `BRAND_OWNER` | organization | Full control of the brand workspace |
| `BRAND_ADMIN` | organization | Campaigns, team, finance except ownership transfer |
| `BRAND_MODERATOR` | organization | Review submissions, no money |
| `BRAND_ANALYST` | organization | Read analytics and exports |
| `BRAND_MEMBER` | organization | Read-only campaign access |
| `AGENCY_OWNER` | organization | Agency workspace and client links |
| `AGENCY_MANAGER` | organization | Client campaigns, no billing changes |
| `SUPPORT_AGENT` | platform | Read users, respond to tickets, no financial data |
| `FINANCE_ADMIN` | platform | Payments, refunds, ledger reads, adjustment requests |
| `RISK_REVIEWER` | platform | Fraud cases, holds, appeals |
| `PLATFORM_ADMIN` | platform | Campaign approval, users, settings |
| `SUPER_ADMIN` | platform | All, plus role grants and flags |

A user may hold roles in several organizations. Effective permissions are computed for the active workspace only.

## 2. Permission keys

`resource:action`. Examples: `campaign:create`, `campaign:read`, `campaign:update`, `campaign:delete`, `campaign:approve`, `submission:create`, `submission:read`, `submission:review`, `application:decide`, `finance:read`, `finance:write`, `withdrawal:approve`, `payout:release`, `ledger:read`, `ledger:adjust`, `fraud:read`, `fraud:decide`, `user:suspend`, `settings:write`, `flag:write`, `audit:read`.

## 3. Matrix

Legend: Y allowed, N denied, O own records only, T tenant scoped, A approval required.

| Permission | Creator | Brand Owner | Brand Admin | Brand Mod | Brand Analyst | Brand Member | Agency Owner | Support | Finance | Risk | Platform Admin | Super |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `profile:read:self` | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| `profile:write:self` | Y | Y | Y | Y | Y | Y | Y | N | N | N | Y | Y |
| `creator:read:public` | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| `campaign:create` | N | Y | Y | N | N | N | Y | N | N | N | N | Y |
| `campaign:read` | Y public | T | T | T | T | T | T | Y | Y | Y | Y | Y |
| `campaign:update` | N | T | T | N | N | N | T | N | N | N | Y | Y |
| `campaign:delete` | N | T draft | T draft | N | N | N | T draft | N | N | N | Y | Y |
| `campaign:approve` | N | N | N | N | N | N | N | N | N | N | Y | Y |
| `campaign:join` | Y | N | N | N | N | N | N | N | N | N | N | Y |
| `application:decide` | N | T | T | T | N | N | T | N | N | N | Y | Y |
| `submission:create` | O | N | N | N | N | N | N | N | N | N | N | Y |
| `submission:read` | O | T | T | T | T | T | T | Y | Y | Y | Y | Y |
| `submission:review` | N | T | T | T | N | N | T | N | N | N | Y | Y |
| `submission:override` | N | N | N | N | N | N | N | N | N | N | A | Y |
| `analytics:read` | O | T | T | T | T | T | T | N | Y | Y | Y | Y |
| `export:create` | N | T | T | N | T | N | T | N | Y | N | Y | Y |
| `finance:read` | N | T | T | N | N | N | T | N | Y | N | Y | Y |
| `finance:write` | N | T | T | N | N | N | T | N | Y | N | N | Y |
| `refund:approve` | N | N | N | N | N | N | N | N | A | N | A | Y |
| `wallet:self` | Y | N | N | N | N | N | N | N | N | N | N | Y |
| `withdrawal:approve` | N | N | N | N | N | N | N | N | A | N | A | Y |
| `payout:release` | N | N | N | N | N | N | N | N | Y | N | Y | Y |
| `ledger:read` | N | N | N | N | N | N | N | N | Y | N | Y | Y |
| `ledger:adjust` | N | N | N | N | N | N | N | N | A | N | A | Y |
| `fraud:read` | N | N | N | N | N | N | N | N | N | Y | Y | Y |
| `fraud:decide` | N | N | N | N | N | N | N | N | N | Y | Y | Y |
| `kyc:read` | O own status | N | N | N | N | N | N | N | N | Y | Y | Y |
| `kyc:decide` | N | N | N | N | N | N | N | N | N | Y | Y | Y |
| `team:invite` | N | T | T | N | N | N | T | N | N | N | N | Y |
| `team:remove` | N | T | T | N | N | N | T | N | N | N | N | Y |
| `org:transfer` | N | A | N | N | N | N | A | N | N | N | N | Y |
| `user:suspend` | N | N | N | N | N | N | N | N | N | N | A | Y |
| `settings:write` | N | N | N | N | N | N | N | N | N | N | A | Y |
| `flag:write` | N | N | N | N | N | N | N | N | N | N | A | Y |
| `audit:read` | N | N | N | N | N | N | N | N | Y | Y | Y | Y |
| `job:retry` | N | N | N | N | N | N | N | N | N | N | Y | Y |

## 4. Rules the matrix cannot express

- **RP-01** A creator cannot review their own submission, even if granted a brand role in the same organization.
- **RP-02** A brand cannot read submissions from another brand, even with a shared agency.
- **RP-03** An agency reads a client only through `agency_clients`.
- **RP-04** A support agent never sees bank details, PAN, or identity documents. Only KYC status.
- **RP-05** A finance admin cannot approve their own adjustment. Maker and checker are distinct users.
- **RP-06** A risk reviewer cannot release a hold they placed. A second reviewer or an admin releases it.
- **RP-07** A brand owner cannot delete an organization with open financial obligations.
- **RP-08** A suspended user loses all permissions except reading their own suspension reason and appealing.
- **RP-09** A platform admin cannot approve external payouts. Release requires `payout:release`, and the actor who posted the round cannot release it.
- **RP-10** A super admin action is always audited and requires 2FA.
- **RP-11** `payout:release` moves pending earnings to available. It does not send money out of the platform; withdrawals are separate.

## 5. Enforcement points

1. Route guard: authenticated.
2. Workspace guard: membership active.
3. Permission guard: key present.
4. Tenant guard: row belongs to the workspace.
5. Ownership guard: row belongs to the user where required.
6. State guard: transition legal.
7. Concurrency guard: version matches.

Each guard has its own test. A missing guard is a security defect, not a style issue.
