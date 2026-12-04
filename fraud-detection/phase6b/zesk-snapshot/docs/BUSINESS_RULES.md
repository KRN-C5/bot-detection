---
status: active
verified_against: packages/reward-engine/src/cpm.ts, apps/api/src/routes
owner: product
---

# Business Rules

Numbered rules. Each maps to code and tests. `BR-###` IDs appear in test names.

## Eligibility and joining

- **BR-001** A creator must have a verified email to join a campaign.
- **BR-002** A creator must have a connected or manually verified account on a campaign platform before submitting.
- **BR-003** Public campaigns allow instant join. Application campaigns require an accepted application. Private campaigns require a valid invitation.
- **BR-004** A creator may join a campaign once. Duplicate join returns `409 ALREADY_JOINED`.
- **BR-005** A creator may not join a campaign that is not `ACTIVE`.
- **BR-006** Country eligibility is checked against the creator's verified country. Unverified country blocks joining paid campaigns, not browsing.
- **BR-007** KYC is required before the first withdrawal, not before joining or browsing.

## Submission

- **BR-010** The submission window defaults to 30 minutes after publication, measured from the server-recorded submission time.
- **BR-011** Publication time comes from the provider. When unavailable, the submission goes to `VERIFICATION_REQUIRED` and an admin sets it from evidence.
- **BR-012** Only allowlisted domains are accepted: `youtube.com`, `youtu.be`, `instagram.com`, `tiktok.com`, `x.com`, `twitter.com`, `facebook.com`.
- **BR-013** The server never fetches an arbitrary user-supplied URL. Resolution goes through the platform adapter.
- **BR-014** One piece of content earns in one campaign. A second submission of the same canonical content ID returns `409 DUPLICATE_SUBMISSION`.
- **BR-015** A creator may submit at most `maxSubmissionsPerCreator` per campaign, default 5.
- **BR-016** Required hashtags, mentions, and disclosures are checked automatically where the API exposes the caption. Otherwise a reviewer checks them.
- **BR-017** A submission with a deleted, private, or region-blocked video is `INVALIDATED`, not `REJECTED`, once verified.
- **BR-018** A creator may withdraw a submission until a reviewer decides.

## Views and eligibility

- **BR-020** Views count from `tracking_starts_at` to `tracking_ends_at`. Views before the window never count.
- **BR-021** The baseline snapshot at window start is recorded. Only the increase counts.
- **BR-022** `minimumEligibleViews` is a threshold, not a deduction. Below it, the submission earns zero for that round.
- **BR-023** A repeated snapshot never creates a second allocation.
- **BR-024** A lower view count creates a correction item. It never creates a negative payout.
- **BR-025** Missing provider data is `UNAVAILABLE`, never zero.
- **BR-026** Manual and API metrics are stored with different `verification_source` and never averaged together.

## CPM rewards

- **BR-030** `cumulativeGross = floor(cumulativeEligibleViews * ratePaise / 1000)`.
- **BR-031** `cappedCumulative = min(cumulativeGross, perSubmissionCapPaise)`.
- **BR-032** `newGross = max(0, cappedCumulative - previouslyAllocatedGross)`.
- **BR-033** `allocation = min(newGross, remainingCreatorAllowance, remainingCampaignBudget)`.
- **BR-034** Caps apply to the cumulative total, never per round.
- **BR-035** Allocation runs inside a transaction with `SELECT ... FOR UPDATE` on the campaign budget row.
- **BR-036** Rounding uses integer floor at the cumulative level, so repeated rounds do not drift.

## Fixed post

- **BR-040** A fixed-post campaign reserves the per-post amount when a submission is approved, before the creator is told it is payable.
- **BR-041** If the reserve fails, approval fails with `CAMPAIGN_BUDGET_EXHAUSTED`. The submission stays `PENDING_REVIEW`.
- **BR-042** The amount is the agreed amount at the submission's rule version, not the current rate.

## Retainer

- **BR-045** A retainer agreement fixes the cycle amount, required deliverables, and the partial policy.
- **BR-046** Proportional policy: `floor(retainer * approvedDeliverables / requiredDeliverables)`.
- **BR-047** All-or-nothing policy pays only when all deliverables are approved.
- **BR-048** The cycle total never exceeds the retainer amount.
- **BR-049** The obligation is reserved before the agreement activates.

## Pool

- **BR-052** A pool pays only after the final metric cutoff. No fixed payout is promised earlier.
- **BR-053** `share = creatorEligibleViews / totalEligibleViews`.
- **BR-054** Distribution uses largest remainder so the sum equals the distributable pool exactly.
- **BR-055** Zero eligible views means zero payout, not an even split.
- **BR-056** Ties break by creator ID ascending for determinism.
- **BR-057** Unallocated pool from fraud holds returns to the brand after resolution, or is redistributed only if the rules said so before launch.

## Fees

- **BR-060** Brand platform fee is charged on the reward budget, not on the total including tax.
- **BR-061** Creator service fee is deducted from gross reward.
- **BR-062** Fees are read from the campaign's rule version at calculation time.
- **BR-063** Fee changes never apply retroactively to a frozen rule version.
- **BR-064** Payment processing fees are shown at checkout and recorded as an expense, not netted silently against rewards.
- **BR-065** All fee defaults need commercial approval before production.

## Budget

- **BR-070** `unallocated + reserved + allocated = confirmedFunding` at all times.
- **BR-071** No operation may make any bucket negative.
- **BR-072** A campaign cannot publish without captured funding.
- **BR-073** Top-ups increase `unallocated` only after payment confirmation.
- **BR-074** Refunds draw only from `unallocated`.
- **BR-075** Reserved and allocated amounts are creator obligations, not platform money.

## Settlement

- **BR-080** Default cycle: tracking ends, 7 day earning period, 3 day hold, then available.
- **BR-081** Settlement close is idempotent. Re-running returns the stored result.
- **BR-082** A hold blocks release while any linked case is open.
- **BR-083** A timer alone never releases a held amount.
- **BR-084** Settlement records the rule version and calculation version used.

## Withdrawals

- **BR-090** Minimum withdrawal is ₹100.
- **BR-091** A withdrawal reserves funds before the API responds.
- **BR-092** Withdrawal requires a verified payout account and completed KYC.
- **BR-093** A second withdrawal request while one is `PROCESSING` is rejected.
- **BR-094** A provider timeout is reconciled by reference. No automatic resubmission.
- **BR-095** Payout account changes require re-verification and a cooling period, default 24 hours.
- **BR-096** Withdrawals are blocked while a financial hold is active.

## Cancellation and refunds

- **BR-100** Cancelling a campaign refunds only `unallocated`.
- **BR-101** Already approved work remains payable.
- **BR-102** A paused campaign still settles earned rewards.
- **BR-103** Refunds never reduce a creator's available balance.

## Fraud and disputes

- **BR-110** Risk score is advisory. A human makes the final decision.
- **BR-111** A high-risk score places a hold with a recorded reason.
- **BR-112** A creator may appeal a rejection or hold within 30 days.
- **BR-113** Appeals are decided by a different reviewer than the original decision.
- **BR-114** Reversals post compensating journals, never edits.

## Data and privacy

- **BR-120** Public creator profiles show only opted-in fields.
- **BR-121** Bank details are stored encrypted and displayed masked.
- **BR-122** Identity documents are never exposed to support roles.
- **BR-123** Logs exclude tokens, passwords, bank numbers, PAN, and document numbers.

## Determinism

- **BR-130** Given the same inputs, rule version, and calculation version, a reward calculation returns the same output.
- **BR-131** Allocation order for limited funds is by approval time, then submission ID ascending.
- **BR-132** All money math uses integers. No floats anywhere in the path.
