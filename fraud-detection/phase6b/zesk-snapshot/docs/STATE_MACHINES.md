---
status: active
verified_against: apps/api/src/routes, packages/reward-engine/src
owner: engineering
---

# State Machines

Each machine has one owner service, one transition function, and one audit row per transition. Invalid transitions return `409` with the current state.

## 1. Campaign

States: `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `FUNDING_REQUIRED`, `SCHEDULED`, `ACTIVE`, `PAUSED`, `SUBMISSIONS_CLOSED`, `SETTLING`, `COMPLETED`, `ARCHIVED`, `REJECTED`, `CANCELLED`, `SUSPENDED`.

| From | To | Guard | Side effect |
|---|---|---|---|
| DRAFT | PENDING_REVIEW | Required fields valid, at least one platform, rules frozen | Freeze rule version |
| DRAFT | CANCELLED | Owner | None |
| PENDING_REVIEW | APPROVED | Admin with `campaign:approve` | Notify owner |
| PENDING_REVIEW | REJECTED | Admin, reason required | Notify owner |
| APPROVED | FUNDING_REQUIRED | Always | Create funding quote |
| FUNDING_REQUIRED | SCHEDULED | Payment captured and ledger posted | Set start time |
| FUNDING_REQUIRED | CANCELLED | Owner, no obligations | Refund unallocated |
| SCHEDULED | ACTIVE | Scheduler, `starts_at <= now` | Notify members |
| SCHEDULED | CANCELLED | Owner, no obligations | Refund unallocated |
| ACTIVE | PAUSED | Owner or admin, reason | Stop new submissions |
| PAUSED | ACTIVE | Owner or admin | Resume |
| ACTIVE | SUBMISSIONS_CLOSED | Owner, admin, or `ends_at` reached | Reject new submissions |
| PAUSED | SUBMISSIONS_CLOSED | Owner or admin | Reject new submissions |
| SUBMISSIONS_CLOSED | SETTLING | All reviews decided or deadline passed | Start final settlement |
| SETTLING | COMPLETED | All obligations settled, held, or resolved | Release remaining reserve |
| COMPLETED | ARCHIVED | 30 days after completion | Hide from lists |
| ACTIVE | SUSPENDED | Admin, risk reason | Stop submissions and rewards |
| PAUSED | SUSPENDED | Admin | Same |
| SUSPENDED | ACTIVE | Admin, case resolved | Resume |
| SUSPENDED | CANCELLED | Admin, obligations settled first | Refund unallocated only |

Guards that must hold:

1. No activation without a captured payment and a posted funding journal.
2. Pause does not cancel obligations already accrued.
3. Cancel excludes reserved and allocated amounts from any refund.
4. Completion requires zero unresolved holds and zero open disputes.
5. Every transition writes `audit_logs` and increments `version`.

## 2. Submission review

States: `SUBMITTED`, `VERIFYING`, `VERIFICATION_REQUIRED`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `INVALIDATED`.

| From | To | Guard |
|---|---|---|
| SUBMITTED | VERIFYING | URL normalized, membership valid |
| VERIFYING | PENDING_REVIEW | Ownership and eligibility verified |
| VERIFYING | VERIFICATION_REQUIRED | Adapter unavailable or metrics missing |
| VERIFICATION_REQUIRED | PENDING_REVIEW | Admin records manual evidence |
| PENDING_REVIEW | APPROVED | Reviewer with `submission:review`, version matches |
| PENDING_REVIEW | REJECTED | Reason code and note required |
| PENDING_REVIEW | WITHDRAWN | Creator, before decision |
| APPROVED | INVALIDATED | Admin, fraud or rule breach, reason required |
| REJECTED | PENDING_REVIEW | Successful appeal only |

Approval and money are separate. `APPROVED` does not mean paid. `INVALIDATED` triggers a reversal workflow, not a silent edit.

## 3. Earnings

States: `NOT_ELIGIBLE`, `TRACKING`, `ACCRUED`, `PENDING_SETTLEMENT`, `ON_HOLD`, `AVAILABLE`, `REVERSED`.

| From | To | Trigger |
|---|---|---|
| NOT_ELIGIBLE | TRACKING | Submission approved and tracking window starts |
| TRACKING | ACCRUED | First eligible allocation posted |
| ACCRUED | PENDING_SETTLEMENT | Settlement round closes |
| PENDING_SETTLEMENT | ON_HOLD | Fraud case, dispute, or rule check |
| PENDING_SETTLEMENT | AVAILABLE | Hold period elapses with no open case |
| ON_HOLD | AVAILABLE | Case resolved in creator's favor |
| ON_HOLD | REVERSED | Case resolved against creator |
| AVAILABLE | REVERSED | Chargeback or confirmed fraud, compensating journal |
| ACCRUED | REVERSED | Content invalidated before settlement |

Rules:

1. A decrease in views never moves `AVAILABLE` backwards automatically. It creates a correction item.
2. Reversal posts a compensating journal and never edits the original.
3. A hold requires a reason and an owner.

## 4. Withdrawal

States: `REQUESTED`, `UNDER_REVIEW`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `REVERSED`, `CANCELLED`.

| From | To | Guard |
|---|---|---|
| REQUESTED | UNDER_REVIEW | Policy requires review, or amount above threshold |
| REQUESTED | PROCESSING | Auto-approved, KYC verified, no holds |
| UNDER_REVIEW | PROCESSING | Finance approval |
| UNDER_REVIEW | CANCELLED | Reviewer rejects, funds released |
| PROCESSING | SUCCEEDED | Provider confirms success |
| PROCESSING | FAILED | Provider confirms definitive failure, funds released |
| PROCESSING | PROCESSING | Timeout: no state change, reconcile by reference |
| SUCCEEDED | REVERSED | Provider reversal or fraud, compensating journal |

Forbidden: a second submission while status is `PROCESSING`. The idempotency key and the provider reference both block it.

## 5. Application

`PENDING`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `EXPIRED`.

| From | To | Guard |
|---|---|---|
| PENDING | ACCEPTED | Brand reviewer, capacity available |
| PENDING | DECLINED | Brand reviewer, reason optional |
| PENDING | WITHDRAWN | Creator |
| PENDING | EXPIRED | Campaign starts or deadline passes |

Accepting creates `campaign_members` in the same transaction.

## 6. Payment

`CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `CANCELLED`, `PARTIALLY_REFUNDED`, `REFUNDED`, `DISPUTED`.

| From | To | Guard |
|---|---|---|
| CREATED | PENDING | Provider order created |
| PENDING | AUTHORIZED | Signed webhook, amount matches |
| PENDING | FAILED | Provider failure or expiry |
| AUTHORIZED | CAPTURED | Capture confirmed |
| CAPTURED | PARTIALLY_REFUNDED | Refund less than total |
| CAPTURED | REFUNDED | Refund equals total |
| CAPTURED | DISPUTED | Chargeback received |

Webhooks are deduplicated by `(provider, provider_event_id)`. Out-of-order events are stored and applied only when the transition is legal.

## 7. Settlement round

`OPEN`, `CALCULATING`, `CALCULATED`, `POSTED`, `CLOSED`, `FAILED`.

| From | To | Guard |
|---|---|---|
| OPEN | CALCULATING | Window ended, metrics frozen |
| CALCULATING | CALCULATED | All submissions computed, totals reconcile |
| CALCULATED | POSTED | Journals committed |
| POSTED | CLOSED | Holds created, notifications queued |
| CALCULATING | FAILED | Any calculation error |

`POSTED` is the idempotency point. Re-running a closed round returns the stored result.

## 8. Fraud case

`OPEN`, `INVESTIGATING`, `HOLD_PLACED`, `RESOLVED_CLEAR`, `RESOLVED_CONFIRMED`, `APPEALED`.

| From | To | Guard |
|---|---|---|
| OPEN | INVESTIGATING | Assigned reviewer |
| INVESTIGATING | HOLD_PLACED | High risk or evidence threshold |
| INVESTIGATING | RESOLVED_CLEAR | Evidence insufficient |
| HOLD_PLACED | RESOLVED_CLEAR | Hold released |
| HOLD_PLACED | RESOLVED_CONFIRMED | Reward reversed |
| RESOLVED_CONFIRMED | APPEALED | Creator appeal within window |
| APPEALED | RESOLVED_CLEAR | Appeal upheld |
| APPEALED | RESOLVED_CONFIRMED | Appeal denied, reason recorded |
