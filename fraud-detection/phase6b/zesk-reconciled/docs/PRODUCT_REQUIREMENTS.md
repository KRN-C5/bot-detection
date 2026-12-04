---
status: active
verified_against: docs/FEATURE_MATRIX.md, docs/DEVELOPMENT_PROGRESS.md
owner: product
---

# CLIPX Product Requirements

Parent company: LIMAT. Primary market: India. Currency: INR.

## 1. Problem

Brands want volume of short-form video from many creators. Creators want predictable pay for work they already do. The handoff between them is manual: spreadsheets, DMs, screenshots of view counts, and delayed payments. Both sides distrust the numbers.

CLIPX replaces that handoff with a funded campaign, a verified submission, a deterministic reward calculation, and an auditable payout.

## 2. Product loop

Brand creates campaign, brand funds it, creator discovers it, creator joins, creator publishes, creator submits a link, the platform verifies ownership and eligibility, the brand reviews, views accrue, rewards settle, creator withdraws.

Every feature either serves this loop or is cut from the pilot.

## 3. Personas

| Persona | Goal | Pain today | Success signal |
|---|---|---|---|
| Brand marketing lead | Many clips, low admin | Chasing creators, unverifiable view counts | Campaign fills, review queue clears |
| Brand finance | Control spend | No audit trail, surprise invoices | Every rupee traceable to a journal |
| Agency manager | Run many clients | Separate logins, manual reports | Client switching, exportable reports |
| Creator, new | First payout | Unclear eligibility, slow payment | Joins, submits, gets paid |
| Creator, established | Reliable income | Disputed views, holdbacks | Predictable settlement dates |
| Platform admin | Keep fraud and money safe | No queue, no evidence | Cases resolved with records |

## 4. Scope

### Milestone A, pilot

Accounts and sessions, organizations and roles, creator and brand shells, Discover, campaign detail, campaign builder with rule versioning, join and application, submission, manual and YouTube verification, CPM rewards, double-entry ledger, settlement rounds, wallet, sandbox funding, sandbox payout, admin review, audit log, the §48 acceptance scenario.

### Milestone B

Fixed-post, retainer, and pool engines. Instagram adapter. Fraud scoring. RazorpayX withdrawals.

### Milestone C

Agencies, referrals, leaderboards, support, advanced reporting, notifications at scale.

### Milestone D, real money

Entity, KYC, marketplace approval, tax and legal review, live provider activation.

### Out of scope for the pilot

Native mobile apps, multi-currency, non-India payouts, subscriptions, managed services, public API for third parties, real-time chat.

## 5. Non-functional targets

| Area | Target | Measured by |
|---|---|---|
| Mobile LCP | ≤ 2.5 s p75 | Lighthouse, field data when available |
| INP | ≤ 200 ms p75 | Web vitals |
| CLS | ≤ 0.1 | Web vitals |
| API read p95 | ≤ 300 ms | Load test, documented load |
| Availability | 99.5% pilot | Uptime checks |
| Ledger integrity | 100% balanced journals | Invariant check on every post |
| Auth | Argon2id, rotating refresh tokens | Code review, tests |
| Accessibility | WCAG 2.2 AA | axe plus manual keyboard pass |

## 6. Business defaults for testing

| Setting | Value | Configurable |
|---|---|---|
| Currency | INR | no at launch |
| Minimum reward budget | ₹5,000 | yes |
| Minimum withdrawal | ₹100 | yes |
| Brand platform fee | 10% | yes, versioned |
| Creator service fee | 5% | yes, versioned |
| Verified agency fee | 8% | yes, versioned |
| Submission window | 30 minutes | per campaign |
| CPM tracking period | 30 days | per campaign |
| Settlement earning period | 7 days | per campaign |
| Post-settlement hold | 3 days | per campaign |
| Fraud bands | 0-29 low, 30-59 medium, 60-100 high | yes |

These are demonstration defaults. Production values need commercial and accounting approval.

## 7. Success metrics for the pilot

- Time from campaign publish to first submission under 48 hours.
- 90% of submissions auto-verified or reviewed within 24 hours.
- Zero ledger imbalances across the acceptance scenario and property tests.
- Withdrawal failure rate below 2% in sandbox.
- p95 submission API under 400 ms at 100 concurrent creators.
- Support tickets per campaign below 0.2.

## 8. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Provider approval delayed | No live money | Sandbox path, activation flags |
| Meta app review slow | No Instagram | Manual verification, feature flag |
| View-count disputes | Creator churn | Immutable snapshots, correction workflow, appeals |
| Fraud | Brand losses | Risk scoring, holds, manual review |
| Scope inflation | Nothing ships | Feature matrix gates, milestone cuts |
| Regulatory | Shutdown risk | No custody, licensed provider, legal review gate |

## 9. Assumptions that need confirmation

1. LIMAT will hold the Razorpay merchant account and complete marketplace onboarding.
2. A qualified accountant will approve the chart of accounts before live money.
3. Campaign reward budgets are brand money held for creators, not platform revenue.
4. Creators are independent contractors, not employees.
5. India-only at launch, with GST and TDS treatment configured by the tax engine, not hardcoded.
