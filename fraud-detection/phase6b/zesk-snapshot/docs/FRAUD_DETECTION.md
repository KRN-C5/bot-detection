---
status: active
verified_against: packages/database/prisma/schema.prisma, apps/api/src/routes, apps/worker/src/handlers.ts
owner: trust
---

# Fraud Detection

## 1. Scope

The pilot has no live platform APIs, so fraud detection is evidence-based and human-reviewed. The design below separates what exists now from what is planned, and never claims an automated signal that is not running.

## 2. Current controls

| Control | Where | Effect |
|---|---|---|
| Duplicate content ID | `Submission` unique `(platform, externalContentId)` | The same post cannot be submitted twice, even across campaigns |
| Membership check | Submission route | Only joined creators can submit |
| Rule-version check | Submission route | A creator cannot submit under rules they did not accept |
| Manual verification | Admin route | Views require an evidence URL and an attested observation |
| Verification required before approval | Submission route | Brand cannot approve unverified work |
| One active withdrawal | Withdrawal route | Prevents parallel payout attempts |
| Available-balance check inside transaction | Withdrawal route | Prevents overdraw under concurrency |
| Idempotency keys | Withdrawal and ledger | Prevents replay double-spend |
| Maker-checker | Settlement release | A second operator is required in production |
| Audit log | All financial actions | Actor, target, before/after, request ID |
| Feature flags | `SANDBOX_WITHDRAWALS`, platform flags | Kill switch without deploy |

## 3. Risk signals (phase B)

| Signal | Data | Weight | Action |
|---|---|---|---|
| View spike | Snapshot growth rate vs campaign median | High | Hold earning, request evidence |
| Views greater than platform public count | Snapshot vs platform API | High | Reject snapshot, flag creator |
| Engagement ratio anomaly | Likes/comments per 1,000 views | Medium | Manual review |
| New account | Account age < 7 days | Medium | Lower per-post cap |
| Duplicate caption or audio | Hash of caption/audio fingerprint | Medium | Cluster review |
| Same payout account across creators | Encrypted account hash | High | Block payout, compliance review |
| Device or IP clustering | Session metadata | Medium | Step-up verification |
| Rapid submit/cancel | Submission events per hour | Low | Rate limit |
| Mismatched ownership | OAuth channel owner vs creator | High | Reject submission |

## 4. Scoring model (planned)

- Score 0–100 from weighted signals.
- 0–29: auto-approve verification.
- 30–69: manual review before earning becomes available.
- 70–100: hold earning, open a fraud case, notify trust team.
- Scores are advisory; money movement always requires a recorded human decision above the low band.

The score must be reproducible: store the signal values, weights version, and model version with each decision.

## 5. Holds

A hold moves an earning from pending or available to the held account:

| Account | Code | Direction |
|---|---|---|
| Creator available earnings | 2120 | DEBIT |
| Creator held earnings | 2110 | CREDIT |

Release reverses it. A hold requires a case ID, a reason code, and an audit entry. Holds are visible to the creator as “Held for review” with a support link.

## 6. Fraud case lifecycle

`OPEN → INVESTIGATING → CONFIRMED → RECOVERED` or `DISMISSED`.

- `OPEN`: created by a signal or a report.
- `INVESTIGATING`: assigned owner, evidence attached.
- `CONFIRMED`: hold applied, payout blocked, creator notified.
- `RECOVERED`: funds returned or written off with maker-checker approval.
- `DISMISSED`: hold released, signal weights reviewed.

## 7. Payout controls

- Withdrawals require a verified payout account.
- A creator with an open fraud case cannot withdraw.
- A creator with a confirmed case is suspended and their earnings are held.
- Payout account changes trigger a cool-down in production.
- High-value withdrawals require a second operator.
- Provider name mismatch is a hard block.

## 8. What the pilot actually enforces

- Duplicate submission rejection.
- Manual verification with evidence.
- No approval before verification.
- One active withdrawal and balance check.
- Audit trail and idempotency.
- Seed data contains one open fraud case for UI and API demonstration, labelled demo.

## 9. What is not implemented

- Automated view-spike scoring.
- Platform API cross-checks.
- Device fingerprinting.
- Payout account hash clustering.
- Case management UI.
- ML model or third-party fraud vendor.

These are explicitly out of scope for Milestone A and must not be described as active.

## 10. Metrics to watch

- Verification rejection rate by admin.
- Brand rejection rate by reason code.
- Duplicate submission attempts per creator.
- Withdrawal failures and reversals.
- Fraud cases opened, confirmed, dismissed.
- Time from submission to verification.
- Share of earnings held.

## 11. Privacy

Fraud signals are personal data under the DPDP Act. Collect the minimum needed, document purpose, restrict access to the trust team, and set a retention period. Do not use signals for any purpose other than fraud prevention and platform integrity without a new notice and consent basis.
